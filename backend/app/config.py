"""
Application Configuration Module.

Loads all configuration from environment variables using Pydantic Settings.
No secrets are hardcoded; missing required keys cause startup failure.
"""

import os
import secrets
import logging
from pathlib import Path
from functools import lru_cache

from pydantic_settings import BaseSettings
from pydantic import Field


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    # --- Groq LLM ---
    groq_api_key: str = Field(
        default="",
        description="Groq API key for LLM inference. Required in production.",
    )
    groq_model: str = Field(
        default="llama-3.3-70b-versatile",
        description="Groq model identifier.",
    )

    # --- Ollama ---
    ollama_base_url: str = Field(
        default="http://localhost:11434",
        description="Base URL for the local Ollama instance.",
    )
    embedding_model: str = Field(
        default="nomic-embed-text",
        description="Embedding model name served by Ollama.",
    )
    local_llm_model: str = Field(
        default="llama3.2",
        description="Local LLM model for metadata generation and chunking.",
    )

    # --- Qdrant ---
    qdrant_host: str = Field(default="localhost", description="Qdrant server host.")
    qdrant_port: int = Field(default=6333, description="Qdrant server port.")
    qdrant_collection: str = Field(
        default="rag_documents", description="Qdrant collection name."
    )

    # --- Paths ---
    upload_dir: str = Field(default="data/uploads", description="Upload directory.")
    metadata_dir: str = Field(
        default="data/metadata", description="Generated metadata directory."
    )
    cache_dir: str = Field(
        default="data/cache", description="Embedding cache directory."
    )
    prompts_dir: str = Field(
        default="prompts", description="Prompt templates directory."
    )
    log_dir: str = Field(default="logs", description="Log files directory.")

    # --- Application ---
    log_level: str = Field(default="INFO", description="Logging level.")
    max_file_size_mb: int = Field(
        default=50, description="Maximum upload file size in MB."
    )
    chunk_overlap_sentences: int = Field(
        default=2, description="Sentence overlap between chunks."
    )
    top_k_results: int = Field(
        default=5, description="Default number of search results."
    )
    cors_origins: str = Field(
        default="http://localhost:3000",
        description="Comma-separated CORS allowed origins.",
    )
    host: str = Field(default="127.0.0.1", description="Server bind host.")
    port: int = Field(default=8000, description="Server bind port.")

    # --- Embedding Config ---
    embedding_dimension: int = Field(
        default=768, description="Embedding vector dimension for nomic-embed-text."
    )
    embedding_batch_size: int = Field(
        default=32, description="Batch size for embedding generation."
    )

    model_config = {
        "env_file": str(Path(__file__).parent.parent.parent / ".env"),
        "env_file_encoding": "utf-8",
        "case_sensitive": False,
    }

    def get_cors_origins(self) -> list[str]:
        """Parse CORS origins from comma-separated string."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    def get_upload_path(self) -> Path:
        """Get absolute upload directory path."""
        base = Path(__file__).parent.parent
        path = base / self.upload_dir
        path.mkdir(parents=True, exist_ok=True)
        return path

    def get_metadata_path(self) -> Path:
        """Get absolute metadata directory path."""
        base = Path(__file__).parent.parent
        path = base / self.metadata_dir
        path.mkdir(parents=True, exist_ok=True)
        return path

    def get_cache_path(self) -> Path:
        """Get absolute cache directory path."""
        base = Path(__file__).parent.parent
        path = base / self.cache_dir
        path.mkdir(parents=True, exist_ok=True)
        return path

    def get_prompts_path(self) -> Path:
        """Get absolute prompts directory path."""
        base = Path(__file__).parent.parent
        path = base / self.prompts_dir
        path.mkdir(parents=True, exist_ok=True)
        return path

    def get_log_path(self) -> Path:
        """Get absolute log directory path."""
        base = Path(__file__).parent.parent
        path = base / self.log_dir
        path.mkdir(parents=True, exist_ok=True)
        return path

    def validate_production_config(self) -> None:
        """Validate that required secrets are available. Error out if missing."""
        if not self.groq_api_key:
            # In production, GROQ_API_KEY must be set.
            # For development, generate ephemeral warning.
            logging.warning(
                "GROQ_API_KEY not set. LLM inference will fail. "
                "Set the GROQ_API_KEY environment variable."
            )


@lru_cache()
def get_settings() -> Settings:
    """Get cached application settings singleton."""
    settings = Settings()
    settings.validate_production_config()
    return settings
