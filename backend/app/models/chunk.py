"""Pydantic models for chunks."""

from typing import Optional

from pydantic import BaseModel, Field


class Chunk(BaseModel):
    """Represents a semantic chunk of a document."""
    chunk_id: str
    document_id: str
    text: str
    chunk_index: int = 0
    start_pos: int = 0
    end_pos: int = 0
    section_heading: str = ""
    token_count: int = 0
    metadata_text: str = ""  # Metadata prepended to chunk for embedding
    table_data: Optional[list[dict]] = None  # Structured table data


class ChunkWithEmbedding(Chunk):
    """Chunk with its embedding vector."""
    embedding: list[float] = Field(default_factory=list)
    embedding_dimension: int = 0


class ChunkWithScore(BaseModel):
    """Retrieved chunk with similarity score."""
    chunk_id: str
    document_id: str
    text: str
    chunk_index: int = 0
    section_heading: str = ""
    score: float = 0.0
    metadata_text: str = ""
    document_title: str = ""
    document_source: str = ""
    table_data: Optional[list[dict]] = None  # Structured table data
