"""Pydantic models for chat operations."""

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class MessageRole(str, Enum):
    """Chat message roles."""
    USER = "user"
    ASSISTANT = "assistant"
    SYSTEM = "system"


class ChatMessage(BaseModel):
    """A single chat message."""
    role: MessageRole
    content: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    citations: list["Citation"] = Field(default_factory=list)


class Citation(BaseModel):
    """Source citation attached to an assistant response."""
    document_id: str
    document_title: str = ""
    chunk_id: str
    chunk_text: str = ""
    chunk_index: int = 0
    section_heading: str = ""
    score: float = 0.0
    has_table_data: bool = False


class ChatRequest(BaseModel):
    """Chat request from the user."""
    message: str = Field(..., min_length=1, max_length=5000)
    conversation_id: Optional[str] = None
    top_k: int = Field(default=5, ge=1, le=20)
    enable_reranking: bool = False
    prompt_template: str = "question_answering"
    provider: Optional[str] = None
    model: Optional[str] = None


class ChatResponse(BaseModel):
    """Chat response from the assistant."""
    message: str
    conversation_id: str
    citations: list[Citation] = Field(default_factory=list)
    debug: Optional["ChatDebugInfo"] = None


class ChatDebugInfo(BaseModel):
    """Debug information for a chat response."""
    retrieval_time_ms: float = 0.0
    llm_time_ms: float = 0.0
    total_time_ms: float = 0.0
    chunks_retrieved: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    prompt_template_used: str = ""
    constructed_prompt_preview: str = ""
    model_used: str = ""


class ConversationHistory(BaseModel):
    """Full conversation history."""
    conversation_id: str
    messages: list[ChatMessage] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class PipelineDebugRequest(BaseModel):
    """Request to run the full pipeline with debug output."""
    query: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)
    prompt_template: str = "question_answering"


class PipelineStage(BaseModel):
    """A single stage in the RAG pipeline debug output."""
    stage_name: str
    stage_index: int
    input_data: dict = Field(default_factory=dict)
    output_data: dict = Field(default_factory=dict)
    duration_ms: float = 0.0
    status: str = "completed"
    error: str = ""


class PipelineDebugResponse(BaseModel):
    """Full pipeline debug output."""
    stages: list[PipelineStage] = Field(default_factory=list)
    final_response: str = ""
    total_time_ms: float = 0.0
    citations: list[Citation] = Field(default_factory=list)
