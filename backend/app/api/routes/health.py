"""
Health check route.

Verifies connectivity to external services (Qdrant, Ollama) and reports status.
"""

import httpx
import logging
from fastapi import APIRouter, Request, Response, status

from app.config import get_settings
from app.services.vector_store import get_vector_store
from app.api.middleware.security import limiter

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/health")
@limiter.limit("30 per minute")
async def health_check(request: Request, response: Response):
    """
    Detailed health check for backend services.
    Checks Qdrant and Ollama status.
    """
    settings = get_settings()
    health_status = {
        "status": "healthy",
        "services": {
            "qdrant": "unknown",
            "ollama": "unknown",
        }
    }
    
    # Check Qdrant
    try:
        vector_store = get_vector_store()
        # Call get_collections to test actual connectivity
        vector_store.client.get_collections()
        health_status["services"]["qdrant"] = "connected"
    except Exception as e:
        logger.error("Healthcheck: Qdrant connection failed: %s", e)
        health_status["services"]["qdrant"] = f"failed: {str(e)}"
        health_status["status"] = "degraded"

    # Check Ollama
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            resp = await client.get(f"{settings.ollama_base_url}/api/tags")
            if resp.status_code == 200:
                health_status["services"]["ollama"] = "connected"
            else:
                health_status["services"]["ollama"] = f"failed: HTTP {resp.status_code}"
                health_status["status"] = "degraded"
    except Exception as e:
        logger.error("Healthcheck: Ollama connection failed: %s", e)
        health_status["services"]["ollama"] = f"failed: {str(e)}"
        health_status["status"] = "degraded"

    if health_status["status"] != "healthy":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        
    return health_status
