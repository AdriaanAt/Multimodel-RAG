"""
Document Registry Service.

Persists and tracks document statuses, file paths, chunk counts, 
and metadata in a local JSON index.
"""

import json
import logging
import asyncio
from pathlib import Path
from typing import Optional, Dict
from datetime import datetime

from app.config import get_settings
from app.models.document import Document, DocumentStatus, DocumentMetadata

logger = logging.getLogger(__name__)

# Lock for registry file write operations to prevent race conditions
_lock = asyncio.Lock()

class DocumentRegistry:
    """Manages document state indexing in JSON."""

    def __init__(self):
        self.settings = get_settings()
        self.registry_file = Path(self.settings.get_upload_path().parent / "documents.json")
        self._ensure_registry_exists()

    def _ensure_registry_exists(self) -> None:
        """Create the registry file if it doesn't exist."""
        if not self.registry_file.exists():
            self.registry_file.parent.mkdir(parents=True, exist_ok=True)
            self._write_raw({})

    def _read_raw(self) -> dict:
        """Read the raw dictionary representation of the registry."""
        try:
            if not self.registry_file.exists():
                return {}
            with open(self.registry_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            logger.error("Failed to read document registry file: %s", e)
            return {}

    def _write_raw(self, data: dict) -> None:
        """Write the raw dictionary representation to the registry file."""
        try:
            with open(self.registry_file, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2, default=str)
        except Exception as e:
            logger.error("Failed to write document registry file: %s", e)

    async def add_document(self, doc: Document) -> None:
        """Add a new document to the registry."""
        async with _lock:
            data = self._read_raw()
            # Convert Document to JSON-compatible dict (handling datetime)
            doc_dict = json.loads(doc.model_dump_json())
            data[doc.id] = doc_dict
            self._write_raw(data)
            logger.info("Added document %s to registry", doc.id)

    async def update_document(self, doc_id: str, **kwargs) -> Optional[Document]:
        """Update fields of an existing document."""
        async with _lock:
            data = self._read_raw()
            if doc_id not in data:
                logger.warning("Attempted to update non-existent document %s", doc_id)
                return None
            
            doc_dict = data[doc_id]
            for key, val in kwargs.items():
                if key == "status" and isinstance(val, DocumentStatus):
                    doc_dict[key] = val.value
                elif key == "metadata" and isinstance(val, DocumentMetadata):
                    doc_dict[key] = json.loads(val.model_dump_json())
                elif key == "upload_date" and isinstance(val, datetime):
                    doc_dict[key] = val.isoformat()
                else:
                    doc_dict[key] = val
                    
            self._write_raw(data)
            logger.info("Updated document %s in registry", doc_id)
            return self._parse_doc(doc_dict)

    async def get_document(self, doc_id: str) -> Optional[Document]:
        """Retrieve a document by ID."""
        async with _lock:
            data = self._read_raw()
            doc_dict = data.get(doc_id)
            if not doc_dict:
                return None
            return self._parse_doc(doc_dict)

    async def list_documents(self) -> list[Document]:
        """List all documents."""
        async with _lock:
            data = self._read_raw()
            docs = []
            for doc_dict in data.values():
                try:
                    docs.append(self._parse_doc(doc_dict))
                except Exception as e:
                    logger.error("Error parsing document from registry: %s", e)
            # Sort by upload date descending
            docs.sort(key=lambda d: d.upload_date, reverse=True)
            return docs

    async def delete_document(self, doc_id: str) -> bool:
        """Delete a document from the registry."""
        async with _lock:
            data = self._read_raw()
            if doc_id in data:
                del data[doc_id]
                self._write_raw(data)
                logger.info("Deleted document %s from registry", doc_id)
                return True
            return False

    def _parse_doc(self, doc_dict: dict) -> Document:
        """Convert registry dict back to Pydantic Document model."""
        # Handle date parsing
        if "upload_date" in doc_dict and isinstance(doc_dict["upload_date"], str):
            doc_dict["upload_date"] = datetime.fromisoformat(
                doc_dict["upload_date"].replace("Z", "+00:00")
            )
        return Document(**doc_dict)


# Singleton
_registry: Optional[DocumentRegistry] = None

def get_document_registry() -> DocumentRegistry:
    """Get the singleton document registry instance."""
    global _registry
    if _registry is None:
        _registry = DocumentRegistry()
    return _registry
