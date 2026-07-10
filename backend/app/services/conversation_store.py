"""
Conversation Store.

Persists chat conversations to SQLite so they survive server restarts.
Uses aiosqlite for async-friendly file-based storage.
"""

import json
import logging
import os
from pathlib import Path
from datetime import datetime
from typing import Optional

import aiosqlite

from app.models.chat import ChatMessage, Citation, ConversationHistory, MessageRole

logger = logging.getLogger(__name__)

DB_DIR = Path(__file__).parent.parent / "data"
DB_PATH = DB_DIR / "conversations.db"


async def init_db() -> None:
    """Create tables if they don't exist."""
    DB_DIR.mkdir(parents=True, exist_ok=True)
    async with aiosqlite.connect(str(DB_PATH)) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("""
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                created_at TEXT NOT NULL
            )
        """)
        await db.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                citations TEXT NOT NULL DEFAULT '[]',
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            )
        """)
        await db.execute("""
            CREATE INDEX IF NOT EXISTS idx_messages_conversation_id
            ON messages(conversation_id)
        """)
        await db.commit()
    logger.info("Conversation database initialized at %s", DB_PATH)


async def save_message(
    conversation_id: str,
    role: MessageRole,
    content: str,
    citations: Optional[list[Citation]] = None,
) -> None:
    """Append a message to a conversation. Creates the conversation row if needed."""
    now = datetime.utcnow().isoformat()
    citations_json = json.dumps(
        [c.model_dump() for c in citations] if citations else [],
        default=str,
    )

    async with aiosqlite.connect(str(DB_PATH)) as db:
        await db.execute(
            "INSERT OR IGNORE INTO conversations (id, created_at) VALUES (?, ?)",
            (conversation_id, now),
        )
        await db.execute(
            "INSERT INTO messages (conversation_id, role, content, timestamp, citations) "
            "VALUES (?, ?, ?, ?, ?)",
            (conversation_id, role.value, content, now, citations_json),
        )
        await db.commit()


async def get_conversation(conversation_id: str) -> Optional[ConversationHistory]:
    """Reconstruct a full ConversationHistory from the database."""
    async with aiosqlite.connect(str(DB_PATH)) as db:
        db.row_factory = aiosqlite.Row

        cursor = await db.execute(
            "SELECT created_at FROM conversations WHERE id = ?",
            (conversation_id,),
        )
        conv_row = await cursor.fetchone()
        if not conv_row:
            return None

        cursor = await db.execute(
            "SELECT role, content, timestamp, citations FROM messages "
            "WHERE conversation_id = ? ORDER BY id ASC",
            (conversation_id,),
        )
        rows = await cursor.fetchall()

    messages = []
    for row in rows:
        citations_list = []
        try:
            raw = json.loads(row["citations"])
            citations_list = [Citation(**c) for c in raw]
        except (json.JSONDecodeError, TypeError):
            citations_list = []

        messages.append(ChatMessage(
            role=MessageRole(row["role"]),
            content=row["content"],
            timestamp=datetime.fromisoformat(row["timestamp"]),
            citations=citations_list,
        ))

    return ConversationHistory(
        conversation_id=conversation_id,
        messages=messages,
        created_at=datetime.fromisoformat(conv_row["created_at"]),
    )


async def list_conversations() -> list[dict]:
    """Return summary metadata for every conversation."""
    async with aiosqlite.connect(str(DB_PATH)) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute("""
            SELECT c.id, c.created_at, COUNT(m.id) AS message_count
            FROM conversations c
            LEFT JOIN messages m ON m.conversation_id = c.id
            GROUP BY c.id
            ORDER BY c.created_at DESC
        """)
        rows = await cursor.fetchall()

    return [
        {
            "conversation_id": row["id"],
            "message_count": row["message_count"],
            "created_at": row["created_at"],
        }
        for row in rows
    ]


async def delete_conversation(conversation_id: str) -> bool:
    """Delete a conversation and all its messages. Returns True if deleted."""
    async with aiosqlite.connect(str(DB_PATH)) as db:
        cursor = await db.execute(
            "SELECT 1 FROM conversations WHERE id = ?", (conversation_id,)
        )
        if not await cursor.fetchone():
            return False

        await db.execute(
            "DELETE FROM messages WHERE conversation_id = ?", (conversation_id,)
        )
        await db.execute(
            "DELETE FROM conversations WHERE id = ?", (conversation_id,)
        )
        await db.commit()
    return True
