"""Pydantic models for data visualization."""

from pydantic import BaseModel, Field


class TableData(BaseModel):
    """Structured table data extracted from a document."""
    headers: list[str] = Field(default_factory=list)
    rows: list[list[str]] = Field(default_factory=list)
    caption: str = ""


class VisualizeRequest(BaseModel):
    """Request to generate a visualization."""
    table_data: TableData
    user_prompt: str = ""
    document_title: str = ""


class VisualizeResponse(BaseModel):
    """Response containing the generated visualization."""
    image_base64: str = ""
    code_generated: str = ""
    error: str = ""
