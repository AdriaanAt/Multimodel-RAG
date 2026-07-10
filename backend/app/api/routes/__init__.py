"""
API routes initialization.

Exposes a single APIRouter combining all route submodules.
"""

from fastapi import APIRouter

from app.api.routes import health, documents, chat, search, pipeline, prompts, visualize, providers

api_router = APIRouter(prefix="/api")

api_router.include_router(health.router, tags=["health"])
api_router.include_router(documents.router, tags=["documents"])
api_router.include_router(chat.router, tags=["chat"])
api_router.include_router(search.router, tags=["search"])
api_router.include_router(pipeline.router, tags=["pipeline"])
api_router.include_router(prompts.router, tags=["prompts"])
api_router.include_router(visualize.router, tags=["visualize"])
api_router.include_router(providers.router, tags=["providers"])
