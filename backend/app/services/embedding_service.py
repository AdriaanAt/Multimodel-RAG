"""
Embedding Service.

Generates embeddings using nomic-embed-text via Ollama.
Includes batch processing and content-hash-based caching.
"""

import json
import logging
import time
from pathlib import Path
from typing import Optional

import httpx

from app.config import get_settings
from app.utils.file_utils import compute_content_hash

logger = logging.getLogger(__name__)


class EmbeddingService:
    """Service for generating text embeddings via Ollama."""

    def __init__(self):
        self.settings = get_settings()
        self._cache_dir: Optional[Path] = None

    @property
    def cache_dir(self) -> Path:
        """Lazy-load cache directory."""
        if self._cache_dir is None:
            self._cache_dir = self.settings.get_cache_path()
        return self._cache_dir

    async def embed_text(self, text: str) -> list[float]:
        """
        Generate embedding for a single text string.

        Checks cache first, then calls Ollama API.
        """
        # Check cache
        content_hash = compute_content_hash(text)
        cached = self._get_cached_embedding(content_hash)
        if cached is not None:
            return cached

        # Generate via Ollama
        embedding = await self._call_ollama(text)

        # Cache result
        self._cache_embedding(content_hash, embedding)

        return embedding

    async def embed_batch(self, texts: list[str]) -> list[list[float]]:
        """
        Generate embeddings for a batch of texts.

        Processes in configured batch sizes with caching.
        """
        results: list[list[float]] = []
        batch_size = self.settings.embedding_batch_size
        total = len(texts)

        logger.info("Generating embeddings for %d texts (batch_size=%d)", total, batch_size)
        start = time.time()

        for i in range(0, total, batch_size):
            batch = texts[i : i + batch_size]
            batch_embeddings = []
            for text in batch:
                embedding = await self.embed_text(text)
                batch_embeddings.append(embedding)
            results.extend(batch_embeddings)
            logger.info("Embedded %d/%d texts", min(i + batch_size, total), total)

        elapsed = (time.time() - start) * 1000
        logger.info(
            "Embedding generation complete: %d texts in %.1f ms (%.1f ms/text)",
            total, elapsed, elapsed / max(total, 1),
        )

        return results

    async def _call_ollama(self, text: str) -> list[float]:
        """Call Ollama embedding API."""
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                f"{self.settings.ollama_base_url}/api/embed",
                json={
                    "model": self.settings.embedding_model,
                    "input": text,
                },
            )
            response.raise_for_status()
            data = response.json()

            # Ollama returns embeddings in "embeddings" array
            embeddings = data.get("embeddings", [])
            if embeddings and len(embeddings) > 0:
                return embeddings[0]

            raise ValueError("No embedding returned from Ollama")

    def _get_cached_embedding(self, content_hash: str) -> Optional[list[float]]:
        """Retrieve a cached embedding by content hash."""
        cache_file = self.cache_dir / f"{content_hash}.json"
        if cache_file.exists():
            try:
                data = json.loads(cache_file.read_text(encoding="utf-8"))
                return data.get("embedding")
            except (json.JSONDecodeError, KeyError):
                return None
        return None

    def _cache_embedding(self, content_hash: str, embedding: list[float]) -> None:
        """Cache an embedding to disk."""
        cache_file = self.cache_dir / f"{content_hash}.json"
        cache_file.write_text(
            json.dumps({"embedding": embedding}),
            encoding="utf-8",
        )

    async def get_embedding_dimension(self) -> int:
        """Get the dimension of the embedding model by generating a test embedding."""
        test_embedding = await self.embed_text("test")
        return len(test_embedding)


# Singleton instance
_embedding_service: Optional[EmbeddingService] = None


def get_embedding_service() -> EmbeddingService:
    """Get the singleton embedding service instance."""
    global _embedding_service
    if _embedding_service is None:
        _embedding_service = EmbeddingService()
    return _embedding_service
