"""
Chat Service.

Orchestrates the full RAG pipeline:
Query → Retrieve → Prompt Construction → LLM Inference → Response with Citations.
Manages conversation history per session.
Conversations are persisted to SQLite via conversation_store.
"""

import logging
import time
import uuid
from typing import AsyncGenerator, Optional

from app.config import get_settings
from app.models.chat import (
    ChatDebugInfo,
    ChatMessage,
    ChatResponse,
    Citation,
    ConversationHistory,
    MessageRole,
    PipelineDebugResponse,
    PipelineStage,
)
from app.models.chunk import ChunkWithScore
from app.services.llm_service import get_llm_service
from app.services.prompt_manager import get_prompt_manager
from app.services.retriever import get_retriever
from app.services import conversation_store

logger = logging.getLogger(__name__)


class ChatService:
    """Orchestrates the RAG chat pipeline."""

    def __init__(self):
        self.settings = get_settings()
        self.retriever = get_retriever()
        self.prompt_manager = get_prompt_manager()
        self.llm_service = get_llm_service()

    async def chat(
        self,
        message: str,
        conversation_id: Optional[str] = None,
        top_k: int = 5,
        enable_reranking: bool = False,
        prompt_template: str = "",  # kept for backward compat, unused — skill library is always used
        provider: Optional[str] = None,
        model: Optional[str] = None,
    ) -> ChatResponse:
        """
        Process a chat message through the full RAG pipeline.

        The prompt is built from the skill library (all chat-relevant prompt templates).
        The LLM self-selects which skill instructions to follow based on the user's query.
        """
        total_start = time.time()

        # Get or create conversation
        if not conversation_id:
            conversation_id = uuid.uuid4().hex[:16]
        conversation = await _get_or_create_conversation(conversation_id)

        # Add user message to history
        conversation.messages.append(
            ChatMessage(role=MessageRole.USER, content=message)
        )
        await conversation_store.save_message(
            conversation_id, MessageRole.USER, message,
        )

        # Stage 1: Retrieve relevant chunks
        retrieval_start = time.time()
        chunks, retrieval_debug = await self.retriever.retrieve(
            query=message,
            top_k=top_k,
            enable_reranking=enable_reranking,
        )
        retrieval_time = (time.time() - retrieval_start) * 1000

        # Stage 2: Build context from retrieved chunks
        context = self._build_context(chunks)
        chat_history = self._format_chat_history(conversation, max_messages=6)

        # Stage 3: Construct prompt from skill library
        prompt = self._build_skill_prompt(context, message, chat_history)

        # Stage 4: LLM inference
        llm_start = time.time()
        response_text, usage_info = await self.llm_service.generate(
            prompt, provider=provider, model=model
        )
        llm_time = (time.time() - llm_start) * 1000

        # Build citations
        citations = self._build_citations(chunks)

        # Add assistant message to history
        conversation.messages.append(
            ChatMessage(
                role=MessageRole.ASSISTANT,
                content=response_text,
                citations=citations,
            )
        )
        await conversation_store.save_message(
            conversation_id, MessageRole.ASSISTANT, response_text, citations,
        )

        total_time = (time.time() - total_start) * 1000

        debug = ChatDebugInfo(
            retrieval_time_ms=retrieval_time,
            llm_time_ms=llm_time,
            total_time_ms=total_time,
            chunks_retrieved=len(chunks),
            prompt_tokens=usage_info.get("prompt_tokens", 0),
            completion_tokens=usage_info.get("completion_tokens", 0),
            total_tokens=usage_info.get("total_tokens", 0),
            prompt_template_used="skill_library",
            constructed_prompt_preview=prompt[:500] + "..." if len(prompt) > 500 else prompt,
            model_used=usage_info.get("model", ""),
        )

        return ChatResponse(
            message=response_text,
            conversation_id=conversation_id,
            citations=citations,
            debug=debug,
        )

    async def chat_stream(
        self,
        message: str,
        conversation_id: Optional[str] = None,
        top_k: int = 5,
        enable_reranking: bool = False,
        prompt_template: str = "",  # kept for backward compat, unused
        provider: Optional[str] = None,
        model: Optional[str] = None,
    ) -> AsyncGenerator[dict, None]:
        """
        Stream a chat response through the RAG pipeline.

        Yields dicts with type and data for each event.
        The prompt is built from the skill library — the LLM self-selects
        which skill to follow based on the user's query.
        """
        if not conversation_id:
            conversation_id = uuid.uuid4().hex[:16]
        conversation = await _get_or_create_conversation(conversation_id)

        conversation.messages.append(
            ChatMessage(role=MessageRole.USER, content=message)
        )
        await conversation_store.save_message(
            conversation_id, MessageRole.USER, message,
        )

        # Retrieve
        yield {"type": "status", "data": "Searching documents..."}
        chunks, retrieval_debug = await self.retriever.retrieve(
            query=message, top_k=top_k, enable_reranking=enable_reranking,
        )

        # Send citations
        citations = self._build_citations(chunks)
        yield {
            "type": "citations",
            "data": [c.model_dump() for c in citations],
        }

        # Build prompt from skill library
        yield {"type": "status", "data": "Generating response..."}
        context = self._build_context(chunks)
        chat_history = self._format_chat_history(conversation, max_messages=6)
        prompt = self._build_skill_prompt(context, message, chat_history)

        # Stream LLM response
        full_response = ""
        async for token in self.llm_service.generate_stream(prompt, provider=provider, model=model):
            full_response += token
            yield {"type": "token", "data": token}

        # Save to conversation
        conversation.messages.append(
            ChatMessage(
                role=MessageRole.ASSISTANT,
                content=full_response,
                citations=citations,
            )
        )
        await conversation_store.save_message(
            conversation_id, MessageRole.ASSISTANT, full_response, citations,
        )

        yield {"type": "done", "data": {"conversation_id": conversation_id}}

    async def run_pipeline_debug(
        self,
        query: str,
        top_k: int = 5,
    ) -> PipelineDebugResponse:
        """Run the full pipeline and return detailed debug data for each stage."""
        stages: list[PipelineStage] = []
        total_start = time.time()

        # Stage 1: Query Embedding
        stage_start = time.time()
        from app.services.embedding_service import get_embedding_service
        embedding_service = get_embedding_service()
        query_embedding = await embedding_service.embed_text(query)
        stages.append(PipelineStage(
            stage_name="Query Embedding",
            stage_index=0,
            input_data={"query": query},
            output_data={
                "embedding_dimension": len(query_embedding),
                "embedding_preview": query_embedding[:5],
            },
            duration_ms=(time.time() - stage_start) * 1000,
        ))

        # Stage 2: Retrieval
        stage_start = time.time()
        chunks, retrieval_debug = await self.retriever.retrieve(
            query=query, top_k=top_k,
        )
        stages.append(PipelineStage(
            stage_name="Vector Search & Retrieval",
            stage_index=1,
            input_data={"top_k": top_k, "filters": retrieval_debug.get("filters_applied", {})},
            output_data={
                "chunks_found": len(chunks),
                "scores": [{"chunk_id": c.chunk_id, "score": round(c.score, 4)} for c in chunks],
                "search_time_ms": retrieval_debug.get("vector_search_time_ms", 0),
            },
            duration_ms=(time.time() - stage_start) * 1000,
        ))

        # Stage 3: Context Building
        stage_start = time.time()
        context = self._build_context(chunks)
        stages.append(PipelineStage(
            stage_name="Context Construction",
            stage_index=2,
            input_data={"chunks_count": len(chunks)},
            output_data={
                "context_length": len(context),
                "context_preview": context[:500] + "..." if len(context) > 500 else context,
            },
            duration_ms=(time.time() - stage_start) * 1000,
        ))

        # Stage 4: Prompt Construction (skill library)
        stage_start = time.time()
        prompt = self._build_skill_prompt(context, query, "")
        stages.append(PipelineStage(
            stage_name="Prompt Construction",
            stage_index=3,
            input_data={"mode": "skill_library"},
            output_data={
                "prompt_length": len(prompt),
                "prompt_preview": prompt[:800] + "..." if len(prompt) > 800 else prompt,
            },
            duration_ms=(time.time() - stage_start) * 1000,
        ))

        # Stage 5: LLM Inference
        stage_start = time.time()
        response_text, usage_info = await self.llm_service.generate(prompt)
        stages.append(PipelineStage(
            stage_name="LLM Inference",
            stage_index=4,
            input_data={"model": self.settings.groq_model},
            output_data={
                "response_length": len(response_text),
                "tokens": usage_info,
                "response_preview": response_text[:500] + "..." if len(response_text) > 500 else response_text,
            },
            duration_ms=(time.time() - stage_start) * 1000,
        ))

        total_time = (time.time() - total_start) * 1000
        citations = self._build_citations(chunks)

        return PipelineDebugResponse(
            stages=stages,
            final_response=response_text,
            total_time_ms=total_time,
            citations=citations,
        )

    def _build_context(self, chunks: list[ChunkWithScore]) -> str:
        """Build context string from retrieved chunks."""
        if not chunks:
            return "No relevant documents found."

        parts = []
        for i, chunk in enumerate(chunks):
            header = f"[Source {i+1}]"
            if chunk.document_title:
                header += f" {chunk.document_title}"
            if chunk.section_heading:
                header += f" > {chunk.section_heading}"
            header += f" (relevance: {chunk.score:.2f})"
            text = chunk.text

            if chunk.table_data:
                for table in chunk.table_data:
                    md_table = self._table_to_markdown(table)
                    text += f"\n\n{md_table}"

            parts.append(f"{header}\n{text}")

        return "\n\n---\n\n".join(parts)

    def _table_to_markdown(self, table: dict, max_rows: int = 5) -> str:
        """Convert a table_data dict to markdown table string (truncated to max_rows)."""
        headers = table.get("headers", [])
        rows = table.get("rows", [])
        if not headers:
            return ""
        md = "| " + " | ".join(headers) + " |\n"
        md += "| " + " | ".join(["---"] * len(headers)) + " |\n"
        displayed = rows[:max_rows]
        for row in displayed:
            padded = row + [""] * (len(headers) - len(row))
            md += "| " + " | ".join(padded[:len(headers)]) + " |\n"
        if len(rows) > max_rows:
            md += f"\n_({len(rows) - max_rows} more rows omitted — table has {len(rows)} total rows)_\n"
        return md

    def _format_chat_history(
        self, conversation: ConversationHistory, max_messages: int = 6,
    ) -> str:
        """Format recent chat history for prompt context."""
        recent = conversation.messages[-(max_messages + 1):-1]  # Exclude current message
        if not recent:
            return ""

        parts = []
        for msg in recent:
            role = "User" if msg.role == MessageRole.USER else "Assistant"
            parts.append(f"{role}: {msg.content}")

        return "\n".join(parts)

    def _build_skill_prompt(self, context: str, query: str, chat_history: str) -> str:
        """Build the full prompt from the skill library + shared context.

        The skill library (all chat-relevant prompt templates) is loaded and
        the LLM self-selects which skill to follow. Shared data — context,
        query, and chat_history — is appended at the bottom.
        """
        skills = self.prompt_manager.load_all_as_skills()

        if not skills:
            return self._fallback_prompt(context, query, chat_history)

        parts = [skills]
        if chat_history:
            parts.append(f"\n\n## Chat History\n{chat_history}")
        parts.append(f"\n\n## Context Documents\n{context}")
        parts.append(f"\n\n## User Query\n{query}")
        return "".join(parts)

    def _build_citations(self, chunks: list[ChunkWithScore]) -> list[Citation]:
        """Build citation objects from retrieved chunks."""
        return [
            Citation(
                document_id=chunk.document_id,
                document_title=chunk.document_title,
                chunk_id=chunk.chunk_id,
                chunk_text=chunk.text[:300],
                chunk_index=chunk.chunk_index,
                section_heading=chunk.section_heading,
                score=chunk.score,
                has_table_data=chunk.table_data is not None and len(chunk.table_data) > 0,
            )
            for chunk in chunks
        ]

    def _fallback_prompt(self, context: str, query: str, chat_history: str) -> str:
        """Fallback prompt when no skill templates are available."""
        parts = ["Answer the user's question based on the following context.\n"]
        if chat_history:
            parts.append(f"Previous conversation:\n{chat_history}\n")
        parts.append(f"Context:\n{context}\n")
        parts.append(f"Question: {query}\n")
        parts.append("Provide a detailed, accurate answer with citations to the sources.")
        return "\n".join(parts)


async def _get_or_create_conversation(conversation_id: str) -> ConversationHistory:
    """Load from DB or create a new conversation."""
    conv = await conversation_store.get_conversation(conversation_id)
    if conv is None:
        conv = ConversationHistory(conversation_id=conversation_id)
    return conv


async def get_conversation_history(conversation_id: str) -> Optional[ConversationHistory]:
    """Get conversation history by ID."""
    return await conversation_store.get_conversation(conversation_id)


async def clear_conversation(conversation_id: str) -> bool:
    """Clear conversation history."""
    return await conversation_store.delete_conversation(conversation_id)


async def list_conversations() -> list[dict]:
    """List all active conversations."""
    return await conversation_store.list_conversations()


# Singleton
_chat_service: Optional[ChatService] = None


def get_chat_service() -> ChatService:
    """Get the singleton chat service instance."""
    global _chat_service
    if _chat_service is None:
        _chat_service = ChatService()
    return _chat_service
