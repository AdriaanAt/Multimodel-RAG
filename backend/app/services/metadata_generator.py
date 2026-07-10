"""
Metadata Generator Service.

Uses Llama 3.2 via Ollama to generate rich metadata for documents,
with a rule-based fallback if Ollama is unavailable.
"""

import json
import logging
import re
from pathlib import Path
from typing import Optional

import httpx

from app.config import get_settings
from app.models.document import DocumentMetadata
from app.utils.text_utils import truncate_text

logger = logging.getLogger(__name__)

METADATA_PROMPT = """Analyze the following document text and generate structured metadata in JSON format.

Document text (first 3000 characters):
---
{text}
---

Generate a JSON object with these fields:
- "title": A concise descriptive title for the document
- "summary": A 2-3 sentence summary of the document content
- "category": The primary category (e.g., "Technology", "Science", "Business", "Healthcare", "Education", "Legal", "Finance")
- "subcategory": A more specific subcategory
- "keywords": An array of 5-10 relevant keywords
- "tags": An array of 3-5 descriptive tags
- "topics": An array of main topics discussed
- "domain": The knowledge domain (e.g., "Computer Science", "Medicine", "Law")
- "language": The language code (e.g., "en", "es", "fr")
- "entities": An array of named entities (people, organizations, products, locations)
- "document_type": The type of document (e.g., "research_paper", "tutorial", "report", "manual", "article")
- "source": The likely source or origin

Respond with ONLY valid JSON, no extra text."""


async def generate_metadata(
    text: str,
    document_id: str,
    filename: str,
) -> DocumentMetadata:
    """
    Generate rich metadata for a document using LLM.

    Falls back to rule-based extraction if LLM is unavailable.
    """
    settings = get_settings()

    # Try LLM-based generation
    try:
        metadata = await _generate_with_llm(text, settings)
        if metadata:
            metadata.source = filename
            await _save_metadata_markdown(metadata, document_id, settings)
            return metadata
    except Exception as e:
        logger.warning("LLM metadata generation failed: %s. Using fallback.", str(e))

    # Fallback to rule-based extraction
    metadata = _generate_rule_based(text, filename)
    await _save_metadata_markdown(metadata, document_id, settings)
    return metadata


async def _generate_with_llm(
    text: str,
    settings,
) -> Optional[DocumentMetadata]:
    """Generate metadata using Ollama LLM."""
    prompt = METADATA_PROMPT.format(text=truncate_text(text, 3000, ""))

    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            f"{settings.ollama_base_url}/api/generate",
            json={
                "model": settings.local_llm_model,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": 0.1},
            },
        )
        response.raise_for_status()
        result = response.json()
        response_text = result.get("response", "")

    # Extract JSON from response
    json_match = re.search(r'\{[\s\S]*\}', response_text)
    if not json_match:
        logger.warning("Could not extract JSON from LLM response.")
        return None

    try:
        data = json.loads(json_match.group())
        return DocumentMetadata(**data)
    except (json.JSONDecodeError, Exception) as e:
        logger.warning("Failed to parse LLM metadata JSON: %s", str(e))
        return None


def _generate_rule_based(text: str, filename: str) -> DocumentMetadata:
    """Rule-based metadata extraction as fallback."""
    # Extract title from first heading or filename
    title = filename
    lines = text.split("\n")
    for line in lines[:10]:
        line = line.strip()
        if line.startswith("#"):
            title = line.lstrip("#").strip()
            break
        elif line and len(line) < 100:
            title = line
            break

    # Extract keywords from most frequent significant words
    words = re.findall(r'\b[a-zA-Z]{4,}\b', text.lower())
    word_freq = {}
    stop_words = {
        "that", "this", "with", "from", "have", "been", "will", "would",
        "could", "should", "their", "there", "these", "those", "were",
        "what", "when", "where", "which", "while", "about", "after",
        "before", "between", "each", "other", "some", "such", "than",
        "them", "then", "they", "into", "only", "also", "more",
    }
    for word in words:
        if word not in stop_words:
            word_freq[word] = word_freq.get(word, 0) + 1

    sorted_words = sorted(word_freq.items(), key=lambda x: x[1], reverse=True)
    keywords = [w[0] for w in sorted_words[:10]]

    # Summary: first meaningful paragraph
    summary = ""
    for line in lines:
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and len(stripped) > 50:
            summary = truncate_text(stripped, 300)
            break

    return DocumentMetadata(
        title=title,
        summary=summary or truncate_text(text, 200),
        keywords=keywords,
        tags=keywords[:5],
        topics=keywords[:3],
        source=filename,
        language="en",
        document_type="document",
    )


async def _save_metadata_markdown(
    metadata: DocumentMetadata,
    document_id: str,
    settings,
) -> None:
    """Save metadata as a Markdown file for human review."""
    md_path = settings.get_metadata_path() / f"{document_id}.md"

    content = f"""# Document Metadata: {metadata.title}

## Summary
{metadata.summary}

## Classification
- **Category:** {metadata.category}
- **Subcategory:** {metadata.subcategory}
- **Domain:** {metadata.domain}
- **Document Type:** {metadata.document_type}
- **Language:** {metadata.language}
- **Source:** {metadata.source}

## Keywords
{', '.join(metadata.keywords)}

## Tags
{', '.join(metadata.tags)}

## Topics
{', '.join(metadata.topics)}

## Entities
{', '.join(metadata.entities)}

## Additional Attributes
{json.dumps(metadata.additional_attributes, indent=2) if metadata.additional_attributes else 'None'}
"""
    md_path.write_text(content, encoding="utf-8")
    logger.info("Saved metadata markdown for document '%s' to '%s'", document_id, md_path)


def format_metadata_for_chunk(metadata: DocumentMetadata) -> str:
    """Format metadata as a text prefix to prepend to chunks before embedding."""
    parts = []
    if metadata.title:
        parts.append(f"Document: {metadata.title}")
    if metadata.category:
        parts.append(f"Category: {metadata.category}")
    if metadata.domain:
        parts.append(f"Domain: {metadata.domain}")
    if metadata.topics:
        parts.append(f"Topics: {', '.join(metadata.topics[:3])}")
    if metadata.keywords:
        parts.append(f"Keywords: {', '.join(metadata.keywords[:5])}")
    return " | ".join(parts)
