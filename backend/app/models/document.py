"""Pydantic models for documents."""

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class DocumentFormat(str, Enum):
    """Supported document formats."""
    PDF = "pdf"
    DOCX = "docx"
    MARKDOWN = "md"
    TEXT = "txt"
    CSV = "csv"
    HTML = "html"
    URL = "url"
    XLSX = "xlsx"


class DocumentStatus(str, Enum):
    """Document processing status."""
    UPLOADING = "uploading"
    PARSING = "parsing"
    CHUNKING = "chunking"
    GENERATING_METADATA = "generating_metadata"
    EMBEDDING = "embedding"
    INDEXING = "indexing"
    INDEXED = "indexed"
    ERROR = "error"


class DocumentMetadata(BaseModel):
    """Rich metadata generated for a document."""
    title: str = ""
    summary: str = ""
    category: str = ""
    subcategory: str = ""
    keywords: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    topics: list[str] = Field(default_factory=list)
    domain: str = ""
    language: str = "en"
    entities: list[str] = Field(default_factory=list)
    document_type: str = ""
    source: str = ""
    creation_date: str = ""
    additional_attributes: dict = Field(default_factory=dict)


class Document(BaseModel):
    """Document model representing an uploaded and processed document."""
    id: str
    original_filename: str
    stored_filename: str
    format: DocumentFormat
    file_size: int = 0
    status: DocumentStatus = DocumentStatus.UPLOADING
    chunk_count: int = 0
    metadata: Optional[DocumentMetadata] = None
    upload_date: datetime = Field(default_factory=datetime.utcnow)
    processing_time_ms: float = 0.0
    error_message: str = ""
    raw_text_preview: str = ""
    has_tabular_data: bool = False
    tables: list[dict] = Field(default_factory=list)


class DocumentUploadResponse(BaseModel):
    """Response after document upload."""
    document_id: str
    status: DocumentStatus
    message: str


class DocumentListResponse(BaseModel):
    """Response for listing documents."""
    documents: list[Document]
    total: int


class DocumentDetailResponse(BaseModel):
    """Detailed document response with chunks and metadata."""
    document: Document
    chunks: list["ChunkResponse"] = Field(default_factory=list)
    metadata_markdown: str = ""
    table_data: list[dict] = Field(default_factory=list)


class ChunkResponse(BaseModel):
    """Chunk information in API responses."""
    chunk_id: str
    chunk_index: int
    text: str
    section_heading: str = ""
    token_count: int = 0
    has_embedding: bool = False
    has_table_data: bool = False
