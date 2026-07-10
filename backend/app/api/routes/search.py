"""
Search routes.

Exposes semantic vector search with metadata filtering and optional keyword reranking.
"""

import time
import logging

from fastapi import APIRouter, HTTPException, status, Request

from app.models.search import (
    SearchRequest,
    SearchResponse,
    SearchResult,
    SearchDebugInfo,
)
from app.services.retriever import get_retriever
from app.api.middleware.security import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/search")


@router.post("", response_model=SearchResponse)
@limiter.limit("30 per minute")
async def semantic_search(request: Request, body: SearchRequest):
    """
    Perform a semantic search across documents.
    Supports filtering by categories, tags, domain, and specific document IDs.
    """
    retriever = get_retriever()
    start_time = time.time()
    
    try:
        results, debug_info = await retriever.retrieve(
            query=body.query,
            top_k=body.top_k,
            category=body.category,
            tags=body.tags if body.tags else None,
            domain=body.domain,
            document_ids=body.document_ids if body.document_ids else None,
            enable_reranking=body.enable_reranking,
        )
        
        elapsed_ms = (time.time() - start_time) * 1000
        
        # Map ChunkWithScore to SearchResult
        mapped_results = [
            SearchResult(
                chunk_id=r.chunk_id,
                document_id=r.document_id,
                document_title=r.document_title,
                text=r.text,
                section_heading=r.section_heading,
                score=r.score,
                metadata_text=r.metadata_text,
                chunk_index=r.chunk_index,
            )
            for r in results
        ]
        
        # Build SearchDebugInfo
        debug = SearchDebugInfo(
            query_embedding_time_ms=debug_info.get("query_embedding_time_ms", 0.0),
            vector_search_time_ms=debug_info.get("vector_search_time_ms", 0.0),
            reranking_time_ms=debug_info.get("reranking_time_ms", 0.0),
            total_vectors_searched=debug_info.get("raw_results_count", 0),
            filters_applied=debug_info.get("filters_applied", {}),
            embedding_dimension=debug_info.get("embedding_dimension", 0),
        )
        
        return SearchResponse(
            results=mapped_results,
            total_results=len(mapped_results),
            query=body.query,
            search_time_ms=elapsed_ms,
            debug=debug,
        )
        
    except Exception as e:
        logger.exception("Error during semantic search")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Semantic search failed: {str(e)}"
        )
