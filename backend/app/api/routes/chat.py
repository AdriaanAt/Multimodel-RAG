"""
Chat routes.

Handles non-streaming chat requests, WebSocket streaming chat requests,
and conversation history management.
"""

import json
import logging
from typing import Optional

from fastapi import (
    APIRouter,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
    status,
    Request,
)

from app.models.chat import ChatRequest, ChatResponse, ConversationHistory
from app.services.chat_service import (
    get_chat_service,
    list_conversations,
    get_conversation_history,
    clear_conversation,
)
from app.api.middleware.security import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/chat")


@router.post("", response_model=ChatResponse)
@limiter.limit("15 per minute")
async def chat_interaction(request: Request, body: ChatRequest):
    """
    Process a chat message through the RAG pipeline.
    Returns the complete non-streaming response.

    Note: prompt_template is ignored — the skill library (all chat-relevant
    prompt templates) is always loaded and the LLM self-selects which skill
    to follow based on the query.
    """
    chat_service = get_chat_service()
    try:
        response = await chat_service.chat(
            message=body.message,
            conversation_id=body.conversation_id,
            top_k=body.top_k,
            enable_reranking=body.enable_reranking,
            provider=body.provider,
            model=body.model,
        )
        return response
    except Exception as e:
        logger.exception("Error in chat route")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Chat processing failed: {str(e)}"
        )


@router.websocket("/ws/{conversation_id}")
async def websocket_chat(websocket: WebSocket, conversation_id: str):
    """
    WebSocket endpoint for real-time RAG response streaming.
    
    Accepts client parameters via a JSON message, streams status updates,
    citations, and tokens, and terminates with a 'done' event.
    """
    chat_service = get_chat_service()
    await websocket.accept()
    logger.info("WebSocket connected for conversation: %s", conversation_id)
    
    try:
        while True:
            # Receive prompt from client
            data = await websocket.receive_text()
            payload = json.loads(data)
            
            message = payload.get("message", "")
            if not message:
                await websocket.send_json({"type": "error", "data": "Message cannot be empty."})
                continue
                
            top_k = payload.get("top_k", 5)
            enable_reranking = payload.get("enable_reranking", False)
            provider = payload.get("provider")
            model = payload.get("model")

            try:
                # Stream stages and tokens
                async for event in chat_service.chat_stream(
                    message=message,
                    conversation_id=conversation_id,
                    top_k=top_k,
                    enable_reranking=enable_reranking,
                    provider=provider,
                    model=model,
                ):
                    await websocket.send_json(event)
            except Exception as e:
                logger.exception("Error streaming chat response over WebSocket")
                await websocket.send_json({"type": "error", "data": f"Streaming failed: {str(e)}"})
                
    except WebSocketDisconnect:
        logger.info("WebSocket disconnected for conversation: %s", conversation_id)
    except Exception as e:
        logger.error("WebSocket exception: %s", e)
        try:
            await websocket.close()
        except Exception:
            pass


@router.get("/conversations")
@limiter.limit("30 per minute")
async def get_conversations(request: Request):
    """List active user conversation sessions."""
    return await list_conversations()


@router.get("/conversations/{conversation_id}", response_model=ConversationHistory)
@limiter.limit("30 per minute")
async def get_conversation(request: Request, conversation_id: str):
    """Retrieve full message history for a specific conversation session."""
    history = await get_conversation_history(conversation_id)
    if not history:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Conversation with ID '{conversation_id}' not found."
        )
    return history


@router.delete("/conversations/{conversation_id}")
@limiter.limit("20 per minute")
async def delete_conversation(request: Request, conversation_id: str):
    """Clear history for a specific conversation session."""
    success = await clear_conversation(conversation_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Conversation with ID '{conversation_id}' not found."
        )
    return {"message": f"Conversation '{conversation_id}' cleared successfully."}
