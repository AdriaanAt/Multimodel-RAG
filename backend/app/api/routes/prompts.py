"""
Prompt template management routes.

Enables listing, reading, creating, updating, and deleting Markdown prompt templates.
"""

import logging
from fastapi import APIRouter, HTTPException, status, Request
from pydantic import BaseModel, Field

from app.services.prompt_manager import get_prompt_manager
from app.api.middleware.security import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/prompts")


class TemplatePayload(BaseModel):
    """Payload for creating or updating a prompt template."""
    content: str = Field(..., min_length=10, description="The raw markdown prompt template content.")


@router.get("")
@limiter.limit("30 per minute")
async def list_prompt_templates(request: Request):
    """List all available prompt templates and metadata."""
    manager = get_prompt_manager()
    return manager.list_templates()


@router.get("/{name}")
@limiter.limit("30 per minute")
async def get_prompt_template(request: Request, name: str):
    """Retrieve raw markdown template content for a specific template name."""
    manager = get_prompt_manager()
    content = manager.get_template(name)
    if content is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Prompt template '{name}' not found."
        )
    return {"name": name, "content": content}


@router.post("/{name}")
@limiter.limit("15 per minute")
async def create_prompt_template(request: Request, name: str, body: TemplatePayload):
    """Create a new prompt template markdown file."""
    manager = get_prompt_manager()
    try:
        manager.create_template(name, body.content)
        return {"message": f"Prompt template '{name}' created successfully."}
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        logger.exception("Failed to create prompt template")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create prompt template on the server."
        )


@router.put("/{name}")
@limiter.limit("15 per minute")
async def update_prompt_template(request: Request, name: str, body: TemplatePayload):
    """Update an existing prompt template markdown file."""
    manager = get_prompt_manager()
    try:
        manager.update_template(name, body.content)
        return {"message": f"Prompt template '{name}' updated successfully."}
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        logger.exception("Failed to update prompt template")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update prompt template on the server."
        )


@router.delete("/{name}")
@limiter.limit("15 per minute")
async def delete_prompt_template(request: Request, name: str):
    """Delete a prompt template markdown file."""
    manager = get_prompt_manager()
    try:
        manager.delete_template(name)
        return {"message": f"Prompt template '{name}' deleted successfully."}
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        logger.exception("Failed to delete prompt template")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete prompt template from the server."
        )
