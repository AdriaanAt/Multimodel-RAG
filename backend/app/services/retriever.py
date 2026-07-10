"""
Retriever Service.

Multi-stage retrieval: metadata filtering → vector search → optional reranking.
"""

import logging
import time
from typing import Optional

from app.config import get_settings
from app.models.chunk import ChunkWithScore
from app.services.embedding_service import get_embedding_service
from app.services.vector_store import get_vector_store

logger = logging.getLogger(__name__)


class Retriever:
    """Orchestrates the retrieval pipeline."""

    def __init__(self):
        self.settings = get_settings()
        self.embedding_service = get_embedding_service()
        self.vector_store = get_vector_store()

    async def retrieve(
        self,
        query: str,
        top_k: int = 5,
        category: Optional[str] = None,
        tags: Optional[list[str]] = None,
        domain: Optional[str] = None,
        document_ids: Optional[list[str]] = None,
        enable_reranking: bool = False,
    ) -> tuple[list[ChunkWithScore], dict]:
        """
        Retrieve relevant chunks for a query.

        Returns:
            Tuple of (results, debug_info).
        """
        debug_info = {
            "query": query,
            "top_k": top_k,
            "filters_applied": {},
        }

        # Stage 1: Generate query embedding
        embed_start = time.time()
        query_embedding = await self.embedding_service.embed_text(query)
        debug_info["query_embedding_time_ms"] = (time.time() - embed_start) * 1000
        debug_info["embedding_dimension"] = len(query_embedding)

        # Track filters
        if category:
            debug_info["filters_applied"]["category"] = category
        if tags:
            debug_info["filters_applied"]["tags"] = tags
        if domain:
            debug_info["filters_applied"]["domain"] = domain
        if document_ids:
            debug_info["filters_applied"]["document_ids"] = document_ids

        # Stage 2: Vector search with metadata filtering
        search_start = time.time()
        results = await self.vector_store.search(
            query_embedding=query_embedding,
            top_k=top_k * 2 if enable_reranking else top_k,
            category=category,
            tags=tags,
            domain=domain,
            document_ids=document_ids,
        )
        debug_info["vector_search_time_ms"] = (time.time() - search_start) * 1000
        debug_info["raw_results_count"] = len(results)

        # Stage 3: Optional reranking
        if enable_reranking and len(results) > top_k:
            rerank_start = time.time()
            results = await self._rerank(query, results, top_k)
            debug_info["reranking_time_ms"] = (time.time() - rerank_start) * 1000
            debug_info["reranked"] = True
        else:
            debug_info["reranked"] = False

        debug_info["final_results_count"] = len(results)
        return results, debug_info

    async def _rerank(
        self,
        query: str,
        results: list[ChunkWithScore],
        top_k: int,
    ) -> list[ChunkWithScore]:
        """
        Simple reranking using query-chunk text similarity.

        For production, this could be replaced with a cross-encoder model.
        Currently uses a keyword overlap heuristic.
        """
        query_words = set(query.lower().split())

        scored_results = []
        for result in results:
            chunk_words = set(result.text.lower().split())
            overlap = len(query_words & chunk_words)
            # Combine vector score with keyword overlap
            combined_score = result.score * 0.7 + (overlap / max(len(query_words), 1)) * 0.3
            result_copy = result.model_copy()
            result_copy.score = combined_score
            scored_results.append(result_copy)

        scored_results.sort(key=lambda x: x.score, reverse=True)
        return scored_results[:top_k]


# Singleton
_retriever: Optional[Retriever] = None


def get_retriever() -> Retriever:
    """Get the singleton retriever instance."""
    global _retriever
    if _retriever is None:
        _retriever = Retriever()
    return _retriever
