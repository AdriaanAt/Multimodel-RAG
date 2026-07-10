"""
Semantic Chunking Service.

Splits documents into semantically meaningful chunks rather than fixed-size windows.
Strategies:
1. Heading-based: Split at markdown headings
2. Paragraph-based: Split at paragraph boundaries
3. Sentence grouping: Group sentences into chunks respecting size limits
"""

import logging
import uuid
from typing import Optional

from app.models.chunk import Chunk
from app.utils.text_utils import (
    split_by_headings,
    split_sentences,
    estimate_token_count,
)

logger = logging.getLogger(__name__)

# Chunk size limits (in estimated tokens)
MIN_CHUNK_TOKENS = 50
MAX_CHUNK_TOKENS = 512
TARGET_CHUNK_TOKENS = 300


def create_chunks(
    text: str,
    document_id: str,
    overlap_sentences: int = 2,
    max_tokens: int = MAX_CHUNK_TOKENS,
    min_tokens: int = MIN_CHUNK_TOKENS,
) -> list[Chunk]:
    """
    Create semantic chunks from document text.

    Uses a multi-strategy approach:
    1. First splits by headings to respect document structure
    2. Then splits large sections by paragraphs
    3. Finally groups small paragraphs/sentences to reach target size

    Args:
        text: Full document text.
        document_id: Parent document ID.
        overlap_sentences: Number of sentences to overlap between chunks.
        max_tokens: Maximum tokens per chunk.
        min_tokens: Minimum tokens per chunk.

    Returns:
        List of Chunk objects.
    """
    if not text or not text.strip():
        return []

    sections = split_by_headings(text)
    chunks: list[Chunk] = []
    chunk_index = 0

    for section in sections:
        section_chunks = _chunk_section(
            section_text=section["content"],
            section_heading=section["heading"],
            document_id=document_id,
            start_index=chunk_index,
            overlap_sentences=overlap_sentences,
            max_tokens=max_tokens,
            min_tokens=min_tokens,
        )
        chunks.extend(section_chunks)
        chunk_index += len(section_chunks)

    # Post-process: merge very small trailing chunks
    chunks = _merge_small_chunks(chunks, min_tokens)

    # Re-index after merging
    for i, chunk in enumerate(chunks):
        chunk.chunk_index = i

    logger.info(
        "Created %d semantic chunks for document '%s' (avg %d tokens/chunk)",
        len(chunks),
        document_id,
        sum(c.token_count for c in chunks) // max(len(chunks), 1),
    )

    return chunks


def _chunk_section(
    section_text: str,
    section_heading: str,
    document_id: str,
    start_index: int,
    overlap_sentences: int,
    max_tokens: int,
    min_tokens: int,
) -> list[Chunk]:
    """Split a single section into chunks."""
    if not section_text.strip():
        return []

    token_count = estimate_token_count(section_text)

    # If section is small enough, return as one chunk
    if token_count <= max_tokens:
        return [
            Chunk(
                chunk_id=str(uuid.uuid4()),
                document_id=document_id,
                text=section_text.strip(),
                chunk_index=start_index,
                start_pos=0,
                end_pos=len(section_text),
                section_heading=section_heading,
                token_count=token_count,
            )
        ]

    # Split into paragraphs first
    paragraphs = [p.strip() for p in section_text.split("\n\n") if p.strip()]

    if len(paragraphs) <= 1:
        # Single large paragraph — split by sentences
        return _chunk_by_sentences(
            section_text, section_heading, document_id,
            start_index, overlap_sentences, max_tokens,
        )

    # Group paragraphs into chunks
    chunks = []
    current_parts: list[str] = []
    current_tokens = 0

    for para in paragraphs:
        para_tokens = estimate_token_count(para)

        if para_tokens > max_tokens:
            # Flush current buffer
            if current_parts:
                chunks.append(_make_chunk(
                    "\n\n".join(current_parts),
                    section_heading, document_id,
                    start_index + len(chunks),
                ))
                current_parts = []
                current_tokens = 0

            # Split the large paragraph by sentences
            sentence_chunks = _chunk_by_sentences(
                para, section_heading, document_id,
                start_index + len(chunks), overlap_sentences, max_tokens,
            )
            chunks.extend(sentence_chunks)
            continue

        if current_tokens + para_tokens > max_tokens and current_parts:
            chunks.append(_make_chunk(
                "\n\n".join(current_parts),
                section_heading, document_id,
                start_index + len(chunks),
            ))
            # Keep overlap: last paragraph of previous chunk
            if overlap_sentences > 0 and current_parts:
                overlap_text = current_parts[-1]
                current_parts = [overlap_text]
                current_tokens = estimate_token_count(overlap_text)
            else:
                current_parts = []
                current_tokens = 0

        current_parts.append(para)
        current_tokens += para_tokens

    if current_parts:
        chunks.append(_make_chunk(
            "\n\n".join(current_parts),
            section_heading, document_id,
            start_index + len(chunks),
        ))

    return chunks


def _chunk_by_sentences(
    text: str,
    section_heading: str,
    document_id: str,
    start_index: int,
    overlap_sentences: int,
    max_tokens: int,
) -> list[Chunk]:
    """Split text into chunks by grouping sentences."""
    sentences = split_sentences(text)
    if not sentences:
        return [_make_chunk(text, section_heading, document_id, start_index)]

    chunks = []
    current_sentences: list[str] = []
    current_tokens = 0

    for sentence in sentences:
        sent_tokens = estimate_token_count(sentence)

        if current_tokens + sent_tokens > max_tokens and current_sentences:
            chunks.append(_make_chunk(
                " ".join(current_sentences),
                section_heading, document_id,
                start_index + len(chunks),
            ))
            # Overlap: keep last N sentences
            if overlap_sentences > 0:
                overlap = current_sentences[-overlap_sentences:]
                current_sentences = overlap
                current_tokens = sum(estimate_token_count(s) for s in overlap)
            else:
                current_sentences = []
                current_tokens = 0

        current_sentences.append(sentence)
        current_tokens += sent_tokens

    if current_sentences:
        chunks.append(_make_chunk(
            " ".join(current_sentences),
            section_heading, document_id,
            start_index + len(chunks),
        ))

    return chunks


def _make_chunk(
    text: str,
    section_heading: str,
    document_id: str,
    chunk_index: int,
) -> Chunk:
    """Create a Chunk object from text."""
    return Chunk(
        chunk_id=str(uuid.uuid4()),
        document_id=document_id,
        text=text.strip(),
        chunk_index=chunk_index,
        start_pos=0,
        end_pos=len(text),
        section_heading=section_heading,
        token_count=estimate_token_count(text),
    )


def _merge_small_chunks(chunks: list[Chunk], min_tokens: int) -> list[Chunk]:
    """Merge chunks that are below the minimum token threshold."""
    if len(chunks) <= 1:
        return chunks

    merged = []
    i = 0
    while i < len(chunks):
        chunk = chunks[i]
        if chunk.token_count < min_tokens and i + 1 < len(chunks):
            # Merge with next chunk
            next_chunk = chunks[i + 1]
            merged_text = chunk.text + "\n\n" + next_chunk.text
            merged.append(Chunk(
                chunk_id=chunk.chunk_id,
                document_id=chunk.document_id,
                text=merged_text.strip(),
                chunk_index=len(merged),
                start_pos=chunk.start_pos,
                end_pos=next_chunk.end_pos,
                section_heading=chunk.section_heading or next_chunk.section_heading,
                token_count=estimate_token_count(merged_text),
            ))
            i += 2
        else:
            merged.append(chunk)
            i += 1

    return merged
