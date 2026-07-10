"""
Vector Store Service.

Manages Qdrant vector database operations: collection management,
point upsert, search with metadata filtering, and deletion.
"""

import logging
import time
from typing import Optional

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    FilterSelector,
    MatchAny,
    MatchValue,
    PointStruct,
    VectorParams,
)

from app.config import get_settings
from app.models.chunk import ChunkWithScore

logger = logging.getLogger(__name__)


class VectorStore:
    """Qdrant vector database wrapper."""

    def __init__(self):
        self.settings = get_settings()
        self._client: Optional[QdrantClient] = None

    @property
    def client(self) -> QdrantClient:
        """Lazy-initialize Qdrant client."""
        if self._client is None:
            self._client = QdrantClient(
                host=self.settings.qdrant_host,
                port=self.settings.qdrant_port,
            )
        return self._client

    async def ensure_collection(self, dimension: int = 768) -> None:
        """Create the collection if it doesn't exist."""
        collections = self.client.get_collections().collections
        collection_names = [c.name for c in collections]

        if self.settings.qdrant_collection not in collection_names:
            self.client.create_collection(
                collection_name=self.settings.qdrant_collection,
                vectors_config=VectorParams(
                    size=dimension,
                    distance=Distance.COSINE,
                ),
            )
            logger.info(
                "Created Qdrant collection '%s' with dimension %d",
                self.settings.qdrant_collection, dimension,
            )
        else:
            logger.info("Collection '%s' already exists", self.settings.qdrant_collection)

    async def upsert_chunks(
        self,
        chunk_ids: list[str],
        embeddings: list[list[float]],
        payloads: list[dict],
    ) -> None:
        """
        Upsert chunk vectors with metadata payloads.

        Args:
            chunk_ids: Unique IDs for each chunk.
            embeddings: Embedding vectors.
            payloads: Metadata payloads to store with each vector.
        """
        points = []
        for chunk_id, embedding, payload in zip(chunk_ids, embeddings, payloads):
            points.append(
                PointStruct(
                    id=chunk_id,
                    vector=embedding,
                    payload=payload,
                )
            )

        # Upsert in batches of 100
        batch_size = 100
        for i in range(0, len(points), batch_size):
            batch = points[i : i + batch_size]
            self.client.upsert(
                collection_name=self.settings.qdrant_collection,
                points=batch,
            )

        logger.info("Upserted %d vectors to collection '%s'",
                     len(points), self.settings.qdrant_collection)

    async def search(
        self,
        query_embedding: list[float],
        top_k: int = 5,
        category: Optional[str] = None,
        tags: Optional[list[str]] = None,
        domain: Optional[str] = None,
        document_ids: Optional[list[str]] = None,
    ) -> list[ChunkWithScore]:
        """
        Search for similar vectors with optional metadata filtering.

        Args:
            query_embedding: Query vector.
            top_k: Number of results.
            category: Filter by category.
            tags: Filter by any of these tags.
            domain: Filter by domain.
            document_ids: Filter to specific documents.

        Returns:
            List of ChunkWithScore results.
        """
        # Build filter conditions
        must_conditions = []
        if category:
            must_conditions.append(
                FieldCondition(key="category", match=MatchValue(value=category))
            )
        if domain:
            must_conditions.append(
                FieldCondition(key="domain", match=MatchValue(value=domain))
            )
        if document_ids:
            must_conditions.append(
                FieldCondition(key="document_id", match=MatchAny(any=document_ids))
            )

        should_conditions = []
        if tags:
            for tag in tags:
                should_conditions.append(
                    FieldCondition(key="tags", match=MatchValue(value=tag))
                )

        query_filter = None
        if must_conditions or should_conditions:
            query_filter = Filter(
                must=must_conditions if must_conditions else None,
                should=should_conditions if should_conditions else None,
            )

        start = time.time()
        results = self.client.query_points(
            collection_name=self.settings.qdrant_collection,
            query=query_embedding,
            query_filter=query_filter,
            limit=top_k,
            with_payload=True,
        )
        elapsed = (time.time() - start) * 1000

        logger.info(
            "Vector search returned %d results in %.1f ms",
            len(results.points), elapsed,
        )

        chunks = []
        for point in results.points:
            payload = point.payload or {}
            chunks.append(
                ChunkWithScore(
                    chunk_id=str(point.id),
                    document_id=payload.get("document_id", ""),
                    text=payload.get("text", ""),
                    chunk_index=payload.get("chunk_index", 0),
                    section_heading=payload.get("section_heading", ""),
                    score=point.score if point.score else 0.0,
                    metadata_text=payload.get("metadata_text", ""),
                    document_title=payload.get("document_title", ""),
                    document_source=payload.get("document_source", ""),
                    table_data=payload.get("table_data"),
                )
            )

        return chunks

    async def delete_by_document(self, document_id: str) -> int:
        """Delete all vectors belonging to a document."""
        self.client.delete(
            collection_name=self.settings.qdrant_collection,
            points_selector=FilterSelector(
                filter=Filter(
                    must=[
                        FieldCondition(
                            key="document_id",
                            match=MatchValue(value=document_id),
                        )
                    ]
                )
            ),
        )
        logger.info("Deleted vectors for document '%s'", document_id)
        return 0  # Qdrant doesn't return count on delete

    async def get_collection_stats(self) -> dict:
        """Get collection statistics."""
        try:
            info = self.client.get_collection(self.settings.qdrant_collection)
            return {
                "collection_name": self.settings.qdrant_collection,
                "vectors_count": info.vectors_count,
                "points_count": info.points_count,
                "status": str(info.status),
            }
        except Exception as e:
            return {"error": str(e)}

    def close(self) -> None:
        """Close the Qdrant client connection."""
        if self._client:
            self._client.close()
            self._client = None


# Singleton
_vector_store: Optional[VectorStore] = None


def get_vector_store() -> VectorStore:
    """Get the singleton vector store instance."""
    global _vector_store
    if _vector_store is None:
        _vector_store = VectorStore()
    return _vector_store
