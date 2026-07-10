"""
Table Extractor Service.

Extracts structured table data from parsed documents using structural detection
only (no LLM). Supports Excel, CSV, DOCX, HTML, Markdown, and PDF formats.
"""

import csv
import io
import logging
import re
from pathlib import Path
from typing import Optional

from bs4 import BeautifulSoup
from docx import Document as DocxDocument

from app.models.document import DocumentFormat
from app.models.visualization import TableData

logger = logging.getLogger(__name__)


def extract_tables(
    file_bytes: bytes,
    filename: str,
    fmt: DocumentFormat,
) -> list[TableData]:
    """Extract structured tables from a document.

    Args:
        file_bytes: Raw file content.
        filename: Original filename (for logging/context).
        fmt: Detected document format.

    Returns:
        List of TableData objects extracted from the document.
    """
    extractor = _get_extractor(fmt)
    if extractor is None:
        return []

    try:
        tables = extractor(file_bytes, filename)
        logger.info("Extracted %d tables from '%s'", len(tables), filename)
        return tables
    except Exception as e:
        logger.warning("Failed to extract tables from '%s': %s", filename, e)
        return []


def _get_extractor(fmt: DocumentFormat):
    """Get the table extractor function for a given format."""
    extractors = {
        DocumentFormat.XLSX: _extract_xlsx,
        DocumentFormat.CSV: _extract_csv,
        DocumentFormat.DOCX: _extract_docx,
        DocumentFormat.HTML: _extract_html,
        DocumentFormat.MARKDOWN: _extract_markdown,
        DocumentFormat.PDF: _extract_pdf,
    }
    return extractors.get(fmt)


def _extract_xlsx(file_bytes: bytes, filename: str) -> list[TableData]:
    """Extract tables from an Excel .xlsx file using openpyxl."""
    from openpyxl import load_workbook

    wb = load_workbook(io.BytesIO(file_bytes), data_only=True)
    tables: list[TableData] = []

    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            continue

        headers = [str(c) if c is not None else "" for c in rows[0]]
        data_rows = []
        for row in rows[1:]:
            data_rows.append([str(c) if c is not None else "" for c in row])

        tables.append(TableData(
            headers=headers,
            rows=data_rows,
            caption=f"Sheet: {sheet_name}",
        ))

    wb.close()
    return tables


def _extract_csv(file_bytes: bytes, filename: str) -> list[TableData]:
    """Extract tables from a CSV file."""
    text_content = file_bytes.decode("utf-8", errors="replace")
    reader = csv.reader(io.StringIO(text_content))
    rows = list(reader)
    if not rows:
        return []

    headers = rows[0] if rows else []
    data_rows = rows[1:] if len(rows) > 1 else []

    return [TableData(
        headers=headers,
        rows=data_rows,
        caption=Path(filename).stem,
    )]


def _extract_docx(file_bytes: bytes, filename: str) -> list[TableData]:
    """Extract tables from a DOCX file using python-docx."""
    doc = DocxDocument(io.BytesIO(file_bytes))
    tables: list[TableData] = []

    for table in doc.tables:
        rows_data = []
        for row in table.rows:
            rows_data.append([cell.text.strip() for cell in row.cells])

        if not rows_data:
            continue

        headers = rows_data[0] if rows_data else []
        data_rows = rows_data[1:] if len(rows_data) > 1 else []

        tables.append(TableData(
            headers=headers,
            rows=data_rows,
        ))

    return tables


def _extract_html(file_bytes: bytes, filename: str) -> list[TableData]:
    """Extract tables from HTML using BeautifulSoup."""
    soup = BeautifulSoup(file_bytes, "lxml")
    tables: list[TableData] = []

    for html_table in soup.find_all("table"):
        rows_data = []
        for tr in html_table.find_all("tr"):
            cells = tr.find_all(["td", "th"])
            rows_data.append([cell.get_text(strip=True) for cell in cells])

        if not rows_data:
            continue

        headers = rows_data[0] if rows_data else []
        data_rows = rows_data[1:] if len(rows_data) > 1 else []

        tables.append(TableData(
            headers=headers,
            rows=data_rows,
        ))

    return tables


def _extract_markdown(file_bytes: bytes, filename: str) -> list[TableData]:
    """Extract pipe tables from Markdown using regex."""
    text = file_bytes.decode("utf-8", errors="replace")
    tables: list[TableData] = []

    pipe_table_re = re.compile(
        r"^\|.+\|$",
        re.MULTILINE,
    )

    lines = text.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        if not line.strip().startswith("|"):
            i += 1
            continue

        table_lines = []
        while i < len(lines) and lines[i].strip().startswith("|"):
            table_lines.append(lines[i].strip())
            i += 1

        if len(table_lines) < 2:
            continue

        skip_separator = bool(re.match(r"^\|[-:| ]+\|$", table_lines[1]))
        data_lines = table_lines[2:] if skip_separator else table_lines[1:]
        header_line = table_lines[0]

        headers = [h.strip() for h in header_line.strip("|").split("|")]
        rows = []
        for dl in data_lines:
            row = [c.strip() for c in dl.strip("|").split("|")]
            rows.append(row)

        tables.append(TableData(
            headers=headers,
            rows=rows,
        ))

    return tables


def _extract_pdf(file_bytes: bytes, filename: str) -> list[TableData]:
    """Extract tables from PDF using PyMuPDF's find_tables()."""
    import fitz

    doc = fitz.open(stream=file_bytes, filetype="pdf")
    tables: list[TableData] = []

    try:
        for page_num in range(len(doc)):
            page = doc[page_num]
            found = page.find_tables()
            for table in found.tables:
                data = table.extract()
                if not data or len(data) < 2:
                    continue

                headers = [str(c) if c else "" for c in data[0]]
                rows = []
                for row in data[1:]:
                    rows.append([str(c) if c else "" for c in row])

                tables.append(TableData(
                    headers=headers,
                    rows=rows,
                    caption=f"Page {page_num + 1}",
                ))
    finally:
        doc.close()

    return tables
