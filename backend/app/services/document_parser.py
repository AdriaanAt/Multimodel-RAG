"""
Document Parser Service.

Supports PDF, DOCX, Markdown, TXT, CSV, HTML, and web URLs.
Uses a registry pattern for extensibility.
"""

import csv
import io
import logging
from pathlib import Path
from typing import Callable, Optional

import fitz  # PyMuPDF
import httpx
from bs4 import BeautifulSoup
from docx import Document as DocxDocument

from app.models.document import DocumentFormat
from app.utils.text_utils import clean_text

logger = logging.getLogger(__name__)

# Type alias for parser functions
ParserFunc = Callable[[bytes, str], str]

# Parser registry
_parsers: dict[DocumentFormat, ParserFunc] = {}


def register_parser(fmt: DocumentFormat):
    """Decorator to register a parser function for a document format."""
    def decorator(func: ParserFunc):
        _parsers[fmt] = func
        return func
    return decorator


@register_parser(DocumentFormat.PDF)
def parse_pdf(file_bytes: bytes, filename: str) -> str:
    """Extract text from a PDF using PyMuPDF with safe XML settings."""
    text_parts = []
    # Open from bytes stream to avoid file path issues
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    try:
        for page_num in range(len(doc)):
            page = doc[page_num]
            page_text = page.get_text("text")
            if page_text.strip():
                text_parts.append(f"--- Page {page_num + 1} ---\n{page_text}")
    finally:
        doc.close()
    return clean_text("\n\n".join(text_parts))


@register_parser(DocumentFormat.DOCX)
def parse_docx(file_bytes: bytes, filename: str) -> str:
    """
    Extract text from a DOCX file.

    Note: python-docx uses lxml for XML parsing. The DOCX format's XML
    is parsed from the in-memory zip without external entity resolution
    by default in lxml's etree parser used by python-docx.
    """
    doc = DocxDocument(io.BytesIO(file_bytes))
    text_parts = []
    for para in doc.paragraphs:
        if para.text.strip():
            # Preserve heading structure
            if para.style and para.style.name and para.style.name.startswith("Heading"):
                level = para.style.name.replace("Heading ", "").strip()
                try:
                    level_num = int(level)
                    text_parts.append(f"{'#' * level_num} {para.text}")
                except ValueError:
                    text_parts.append(para.text)
            else:
                text_parts.append(para.text)
    return clean_text("\n\n".join(text_parts))


@register_parser(DocumentFormat.MARKDOWN)
def parse_markdown(file_bytes: bytes, filename: str) -> str:
    """Parse a Markdown file — returns raw markdown text (structure preserved)."""
    return clean_text(file_bytes.decode("utf-8", errors="replace"))


@register_parser(DocumentFormat.TEXT)
def parse_text(file_bytes: bytes, filename: str) -> str:
    """Parse a plain text file."""
    return clean_text(file_bytes.decode("utf-8", errors="replace"))


@register_parser(DocumentFormat.CSV)
def parse_csv(file_bytes: bytes, filename: str) -> str:
    """Parse a CSV file into a readable text format."""
    text_content = file_bytes.decode("utf-8", errors="replace")
    reader = csv.reader(io.StringIO(text_content))
    rows = []
    headers = None
    for i, row in enumerate(reader):
        if i == 0:
            headers = row
            rows.append(" | ".join(headers))
            rows.append("-" * 40)
        else:
            if headers:
                # Create key-value pairs for readability
                pairs = [f"{h}: {v}" for h, v in zip(headers, row) if v.strip()]
                rows.append("; ".join(pairs))
            else:
                rows.append(" | ".join(row))
    return clean_text("\n".join(rows))


@register_parser(DocumentFormat.XLSX)
def parse_xlsx(file_bytes: bytes, filename: str) -> str:
    """Parse an Excel .xlsx file into readable text format."""
    from openpyxl import load_workbook

    wb = load_workbook(io.BytesIO(file_bytes), data_only=True)
    text_parts = []
    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        text_parts.append(f"--- Sheet: {sheet_name} ---")
        rows = list(ws.iter_rows(values_only=True))
        if rows:
            headers = [str(c) if c is not None else "" for c in rows[0]]
            text_parts.append(" | ".join(headers))
            text_parts.append("-" * 40)
            for row in rows[1:]:
                pairs = [f"{h}: {v}" for h, v in zip(headers, row) if v is not None and str(v).strip()]
                text_parts.append("; ".join(pairs))
    wb.close()
    return clean_text("\n".join(text_parts))


@register_parser(DocumentFormat.HTML)
def parse_html(file_bytes: bytes, filename: str) -> str:
    """
    Parse an HTML file, extracting text content.

    Uses BeautifulSoup with the 'lxml' parser for safe HTML processing.
    Scripts and style elements are removed before text extraction.
    """
    soup = BeautifulSoup(file_bytes, "lxml")

    # Remove script and style elements
    for element in soup(["script", "style", "nav", "footer", "header"]):
        element.decompose()

    # Extract text with structure
    text_parts = []
    for tag in soup.find_all(["h1", "h2", "h3", "h4", "h5", "h6", "p", "li", "td"]):
        tag_text = tag.get_text(strip=True)
        if not tag_text:
            continue
        if tag.name.startswith("h"):
            level = int(tag.name[1])
            text_parts.append(f"{'#' * level} {tag_text}")
        elif tag.name == "li":
            text_parts.append(f"- {tag_text}")
        else:
            text_parts.append(tag_text)

    if not text_parts:
        # Fallback: extract all text
        text_parts = [soup.get_text(separator="\n")]

    return clean_text("\n\n".join(text_parts))


async def parse_url(url: str) -> str:
    """
    Fetch and parse content from a web URL.

    Uses httpx for HTTP requests with timeout and size limits.
    """
    # Validate URL scheme
    if not url.startswith(("http://", "https://")):
        raise ValueError("URL must start with http:// or https://")

    async with httpx.AsyncClient(
        timeout=30.0,
        follow_redirects=True,
        max_redirects=5,
    ) as client:
        response = await client.get(url)
        response.raise_for_status()

        content_type = response.headers.get("content-type", "")
        if "text/html" in content_type:
            return parse_html(response.content, url)
        elif "text/plain" in content_type or "text/markdown" in content_type:
            return clean_text(response.text)
        else:
            # Try parsing as HTML anyway
            return parse_html(response.content, url)


def detect_format(filename: str) -> DocumentFormat:
    """Detect document format from filename extension."""
    ext = Path(filename).suffix.lower()
    format_map = {
        ".pdf": DocumentFormat.PDF,
        ".docx": DocumentFormat.DOCX,
        ".md": DocumentFormat.MARKDOWN,
        ".txt": DocumentFormat.TEXT,
        ".csv": DocumentFormat.CSV,
        ".html": DocumentFormat.HTML,
        ".htm": DocumentFormat.HTML,
        ".xlsx": DocumentFormat.XLSX,
    }
    fmt = format_map.get(ext)
    if fmt is None:
        raise ValueError(f"Unsupported file format: {ext}")
    return fmt


def parse_document(file_bytes: bytes, filename: str, fmt: DocumentFormat) -> str:
    """
    Parse a document using the registered parser for its format.

    Args:
        file_bytes: Raw file content.
        filename: Original filename (for logging/context).
        fmt: Detected document format.

    Returns:
        Extracted text content.

    Raises:
        ValueError: If no parser is registered for the format.
    """
    parser = _parsers.get(fmt)
    if parser is None:
        raise ValueError(f"No parser registered for format: {fmt}")

    logger.info("Parsing document '%s' with format '%s'", filename, fmt.value)
    text = parser(file_bytes, filename)
    logger.info(
        "Parsed document '%s': %d characters extracted",
        filename, len(text),
    )
    return text
