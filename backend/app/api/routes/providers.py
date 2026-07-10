"""
Provider management routes.

Handles CRUD for LLM provider API keys, model selection, and active provider.
"""

import logging
from fastapi import APIRouter, HTTPException, status

from app.models.provider import (
    ListProvidersResponse,
    SetApiKeyRequest,
    SetActiveProviderRequest,
)
from app.services.provider_manager import get_provider_manager

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/providers")


@router.get("", response_model=ListProvidersResponse)
async def list_providers():
    """List all configured providers with their status."""
    provider_manager = get_provider_manager()
    return provider_manager.list_providers()


@router.post("/{provider}/api-key")
async def set_api_key(provider: str, body: SetApiKeyRequest):
    """Set the API key for a provider."""
    provider_manager = get_provider_manager()
    valid_providers = [p.value for p in provider_manager.settings.__annotations__.keys() if False]
    # Simpler validation
    from app.models.provider import ProviderType
    try:
        ProviderType(provider)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown provider: {provider}"
        )

    provider_manager.set_api_key(provider, body.api_key)
    return {"message": f"API key set for {provider}"}


@router.delete("/{provider}/api-key")
async def delete_api_key(provider: str):
    """Remove the API key for a provider."""
    provider_manager = get_provider_manager()
    from app.models.provider import ProviderType
    try:
        ProviderType(provider)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown provider: {provider}"
        )

    success = provider_manager.delete_api_key(provider)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No API key found for {provider}"
        )
    return {"message": f"API key removed for {provider}"}


@router.get("/{provider}/models")
async def list_models(provider: str):
    """List available models for a provider."""
    from app.models.provider import PROVIDER_MODELS, ProviderType
    try:
        ProviderType(provider)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown provider: {provider}"
        )
    return {"provider": provider, "models": PROVIDER_MODELS.get(provider, [])}


@router.post("/active")
async def set_active_provider(body: SetActiveProviderRequest):
    """Set the active provider and optionally the model."""
    provider_manager = get_provider_manager()
    from app.models.provider import ProviderType
    try:
        ProviderType(body.provider)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown provider: {body.provider}"
        )

    provider_manager.set_active_provider(body.provider, body.model)
    return {"message": f"Active provider set to {body.provider}", "model": body.model}


@router.get("/active")
async def get_active_provider():
    """Get the currently active provider and model."""
    provider_manager = get_provider_manager()
    provider, _, model = provider_manager.get_active_provider()
    return {"provider": provider, "model": model}
