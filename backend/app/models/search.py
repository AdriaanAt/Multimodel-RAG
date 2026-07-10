"""Pydantic models for search operations."""

from typing import Optional

from pydantic import BaseModel, Field


class SearchRequest(BaseModel):
    """Search request with query and optional metadata filters."""
    query: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=50)
    category: Optional[str] = None
    tags: list[str] = Field(default_factory=list)
    domain: Optional[str] = None
    document_ids: list[str] = Field(default_factory=list)
    enable_reranking: bool = False


class SearchResult(BaseModel):
    """Individual search result."""
    chunk_id: str
    document_id: str
    document_title: str = ""
    text: str
    section_heading: str = ""
    score: float
    metadata_text: str = ""
    chunk_index: int = 0


class SearchResponse(BaseModel):
    """Search response with results and debug info."""
    results: list[SearchResult]
    total_results: int
    query: str
    search_time_ms: float = 0.0
    debug: Optional["SearchDebugInfo"] = None


class SearchDebugInfo(BaseModel):
    """Debug information for a search operation."""
    query_embedding_time_ms: float = 0.0
    vector_search_time_ms: float = 0.0
    reranking_time_ms: float = 0.0
    total_vectors_searched: int = 0
    filters_applied: dict = Field(default_factory=dict)
    embedding_dimension: int = 0
