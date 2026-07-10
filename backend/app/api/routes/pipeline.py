"""
Pipeline debugging routes.

Provides endpoints to trace and visualize intermediate outputs of each RAG stage:
Query Embedding → Retrieval → Context Construction → Prompt Construction → LLM Inference.
"""

import logging
from fastapi import APIRouter, HTTPException, status, Request

from app.models.chat import PipelineDebugRequest, PipelineDebugResponse
from app.services.chat_service import get_chat_service
from app.api.middleware.security import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/pipeline")


@router.post("/debug", response_model=PipelineDebugResponse)
@limiter.limit("15 per minute")
async def debug_pipeline_stages(request: Request, body: PipelineDebugRequest):
    """
    Execute the RAG pipeline synchronously, gathering detailed debug outputs
    for every stage. Useful for pipeline visualizer.
    """
    chat_service = get_chat_service()
    
    try:
        debug_response = await chat_service.run_pipeline_debug(
            query=body.query,
            top_k=body.top_k,
        )
        return debug_response
    except Exception as e:
        logger.exception("Error in pipeline debug execution")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Pipeline trace failed: {str(e)}"
        )
