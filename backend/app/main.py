"""
Main FastAPI Application.

Wires up routes, middleware, exception handlers, and lifecycle startup/shutdown tasks.
"""

import logging
from pathlib import Path
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded
from slowapi import _rate_limit_exceeded_handler

from app.config import get_settings
from app.api.routes import api_router
from app.api.middleware.security import (
    SecurityHeadersMiddleware,
    RequestLoggingMiddleware,
    limiter,
)
from app.services.vector_store import get_vector_store
from app.services.embedding_service import get_embedding_service
from app.services import conversation_store

# Configure logging
settings = get_settings()
logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle events manager for the FastAPI application."""
    logger.info("Initializing RAG backend services...")
    settings = get_settings()
    
    # 1. Ensure required data directories exist
    settings.get_upload_path()
    settings.get_metadata_path()
    settings.get_cache_path()
    settings.get_prompts_path()
    settings.get_log_path()
    
    # 2. Initialize conversation database
    try:
        await conversation_store.init_db()
        logger.info("Conversation database initialized.")
    except Exception as e:
        logger.error("Failed to initialize conversation database: %s", e)

    # 3. Check connections & initialize vector store collection
    try:
        vector_store = get_vector_store()
        embedding_service = get_embedding_service()
        
        # Test connection by ensuring collection
        logger.info("Verifying vector store connectivity and collection status...")
        await vector_store.ensure_collection(dimension=settings.embedding_dimension)
        logger.info("Vector database check successful.")
    except Exception as e:
        logger.error(
            "CRITICAL: Failed to connect to Qdrant or initialize collection: %s. "
            "Ensure Qdrant server is running on %s:%d.",
            e,
            settings.qdrant_host,
            settings.qdrant_port,
        )
        
    yield
    
    # Shutdown steps
    logger.info("Shutting down RAG backend services...")
    try:
        vector_store = get_vector_store()
        vector_store.close()
    except Exception as e:
        logger.error("Error closing vector store connection: %s", e)
    logger.info("Shutdown complete.")


app = FastAPI(
    title="RAG Web Application API",
    description="Production-ready Retrieval-Augmented Generation API backend.",
    version="1.0.0",
    lifespan=lifespan,
)

# Attach rate limiter to app state
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Custom exception handler for fallback JSON errors
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please contact the administrator."},
    )

# CORS Middleware (strict origin settings, no wildcard in prod)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

# Custom security and request logging middleware
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RequestLoggingMiddleware)

# Include main API router
app.include_router(api_router)


@app.get("/")
async def root():
    """Root redirect / landing info."""
    return {
        "app": "RAG Web Application Backend API",
        "version": "1.0.0",
        "documentation": "/docs",
        "status": "online",
    }


if __name__ == "__main__":
    import uvicorn
    # Bind to 127.0.0.1 for local security as mandated by test requirements
    uvicorn.run(
        "main:app",
        host=settings.host,
        port=settings.port,
        reload=True,
    )
