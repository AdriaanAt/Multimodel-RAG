"""
Documents management routes.

Handles document upload, URL indexing, listing, status updates, deletion,
and chunk retrieval. Employs FastAPI BackgroundTasks for asynchronous RAG ingestion.
"""

import time
import logging
from datetime import datetime
from typing import Optional
from pathlib import Path

from fastapi import (
    APIRouter,
    UploadFile,
    File,
    BackgroundTasks,
    HTTPException,
    status,
    Response,
    Request,
)
from pydantic import BaseModel, HttpUrl
from qdrant_client.models import Filter, FieldCondition, MatchValue

from app.config import get_settings
from app.models.document import (
    Document,
    DocumentFormat,
    DocumentStatus,
    DocumentUploadResponse,
    DocumentListResponse,
    DocumentDetailResponse,
    ChunkResponse,
)
from app.utils.file_utils import (
    validate_file_extension,
    validate_file_content,
    validate_file_size,
    generate_stored_filename,
    safe_join_path,
    get_document_id,
)
from app.services.document_parser import (
    parse_document,
    parse_url,
    detect_format,
)
from app.services.document_registry import get_document_registry
from app.services.metadata_generator import (
    generate_metadata,
    format_metadata_for_chunk,
)
from app.services.semantic_chunker import create_chunks
from app.services.embedding_service import get_embedding_service
from app.services.vector_store import get_vector_store
from app.services.table_extractor import extract_tables
from app.models.visualization import TableData
from app.api.middleware.security import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/documents")


class UrlUploadRequest(BaseModel):
    """Payload for indexing a document from a URL."""
    url: HttpUrl


async def process_document_pipeline(
    document_id: str,
    file_bytes: bytes,
    original_filename: str,
    stored_filename: Optional[str],
    fmt: DocumentFormat,
) -> None:
    """
    Asynchronous document ingestion pipeline running in the background.
    
    Stages:
    1. Parse (Extract Text)
    2. Generate Metadata (via LLM or Fallback)
    3. Semantic Chunking
    4. Embedding Generation (nomic-embed-text via Ollama)
    5. Vector Storage Indexing (Qdrant)
    """
    settings = get_settings()
    registry = get_document_registry()
    vector_store = get_vector_store()
    embedding_service = get_embedding_service()
    
    start_time = time.time()
    
    try:
        # --- Stage 1: PARSING ---
        await registry.update_document(document_id, status=DocumentStatus.PARSING)
        logger.info("Pipeline [%s]: Starting parsing", document_id)
        
        if fmt == DocumentFormat.URL:
            text = await parse_url(original_filename)
        else:
            text = parse_document(file_bytes, original_filename, fmt)
            
        if not text.strip():
            raise ValueError("No text could be extracted from the document.")
            
        raw_preview = text[:500] + "..." if len(text) > 500 else text

        # Extract tables for visualization support
        if fmt == DocumentFormat.URL:
            tables: list[TableData] = []
        else:
            tables = extract_tables(file_bytes, original_filename, fmt)

        # --- Stage 2: GENERATING_METADATA ---
        await registry.update_document(document_id, status=DocumentStatus.GENERATING_METADATA)
        logger.info("Pipeline [%s]: Generating metadata", document_id)
        metadata = await generate_metadata(text, document_id, original_filename)

        # --- Stage 3: CHUNKING ---
        await registry.update_document(document_id, status=DocumentStatus.CHUNKING)
        logger.info("Pipeline [%s]: Creating semantic chunks", document_id)
        chunks = create_chunks(
            text, 
            document_id, 
            overlap_sentences=settings.chunk_overlap_sentences
        )
        
        if not chunks:
            raise ValueError("Semantic chunker returned zero chunks.")

        # --- Stage 4: EMBEDDING ---
        await registry.update_document(document_id, status=DocumentStatus.EMBEDDING)
        logger.info("Pipeline [%s]: Generating embeddings", document_id)
        
        # Format chunk texts by prepending metadata context for better retrieval
        metadata_prefix = format_metadata_for_chunk(metadata)
        embed_texts = []
        for c in chunks:
            if metadata_prefix:
                embed_texts.append(f"{metadata_prefix} | {c.text}")
            else:
                embed_texts.append(c.text)
                
        embeddings = await embedding_service.embed_batch(embed_texts)
        
        # --- Stage 5: INDEXING ---
        await registry.update_document(document_id, status=DocumentStatus.INDEXING)
        logger.info("Pipeline [%s]: Indexing vectors in Qdrant", document_id)
        
        # Get actual embedding dimension
        dimension = len(embeddings[0]) if embeddings else settings.embedding_dimension
        await vector_store.ensure_collection(dimension=dimension)
        
        chunk_ids = [c.chunk_id for c in chunks]
        table_data_json = [t.model_dump() for t in tables]
        payloads = [
            {
                "document_id": document_id,
                "text": c.text,
                "chunk_index": c.chunk_index,
                "section_heading": c.section_heading,
                "metadata_text": metadata_prefix,
                "document_title": metadata.title,
                "document_source": original_filename,
                "table_data": table_data_json if table_data_json else None,
            }
            for c in chunks
        ]
        
        await vector_store.upsert_chunks(chunk_ids, embeddings, payloads)
        
        # --- COMPLETE ---
        has_tables = len(tables) > 0
        processing_time = (time.time() - start_time) * 1000
        await registry.update_document(
            document_id,
            status=DocumentStatus.INDEXED,
            chunk_count=len(chunks),
            processing_time_ms=processing_time,
            metadata=metadata,
            has_tabular_data=has_tables,
            tables=table_data_json,
            raw_text_preview=raw_preview,
        )
        logger.info("Pipeline [%s]: Indexing completed successfully in %.2fms", document_id, processing_time)

    except Exception as e:
        processing_time = (time.time() - start_time) * 1000
        logger.exception("Pipeline [%s]: Ingestion failed", document_id)
        await registry.update_document(
            document_id,
            status=DocumentStatus.ERROR,
            error_message=str(e),
            processing_time_ms=processing_time,
        )


@router.post("/upload", response_model=DocumentUploadResponse)
@limiter.limit("10 per minute")
async def upload_file(
    request: Request, # required by slowapi
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
):
    """
    Upload a document file (PDF, DOCX, MD, TXT, CSV, HTML) and index it.
    Validates file extension, magic bytes, and size, then spawns indexing task.
    """
    settings = get_settings()
    registry = get_document_registry()
    
    # 1. Validate file extension
    try:
        ext = validate_file_extension(file.filename)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
        
    # 2. Read bytes for validation
    file_bytes = await file.read()
    file_size = len(file_bytes)
    
    # 3. Validate file size and content magic bytes
    try:
        validate_file_size(file_size)
        validate_file_content(file_bytes, ext)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

    # 4. Save to disk securely (prevent path traversal / directory escaping)
    stored_name = generate_stored_filename(file.filename)
    try:
        upload_path = safe_join_path(settings.get_upload_path(), stored_name)
        upload_path.write_bytes(file_bytes)
    except Exception as e:
        logger.error("Failed to write uploaded file to disk: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save uploaded file on the server."
        )

    # 5. Create Document record in registry
    doc_id = get_document_id()
    fmt = detect_format(file.filename)
    
    doc = Document(
        id=doc_id,
        original_filename=file.filename,
        stored_filename=stored_name,
        format=fmt,
        file_size=file_size,
        status=DocumentStatus.UPLOADING,
    )
    await registry.add_document(doc)

    # 6. Trigger background ingestion pipeline
    background_tasks.add_task(
        process_document_pipeline,
        document_id=doc_id,
        file_bytes=file_bytes,
        original_filename=file.filename,
        stored_filename=stored_name,
        fmt=fmt,
    )

    return DocumentUploadResponse(
        document_id=doc_id,
        status=DocumentStatus.UPLOADING,
        message="Document uploaded. Processing started in the background."
    )


@router.post("/url", response_model=DocumentUploadResponse)
@limiter.limit("10 per minute")
async def upload_url(
    request: Request,
    body: UrlUploadRequest,
    background_tasks: BackgroundTasks,
):
    """
    Index content by scraping a web URL.
    Spawns background task to fetch, parse, chunk, embed, and index content.
    """
    registry = get_document_registry()
    url_str = str(body.url)
    
    doc_id = get_document_id()
    doc = Document(
        id=doc_id,
        original_filename=url_str,
        stored_filename="", # URL has no local uploaded file
        format=DocumentFormat.URL,
        file_size=0,
        status=DocumentStatus.UPLOADING,
    )
    await registry.add_document(doc)

    # Trigger background ingestion pipeline
    background_tasks.add_task(
        process_document_pipeline,
        document_id=doc_id,
        file_bytes=b"", # Will be fetched in the task
        original_filename=url_str,
        stored_filename=None,
        fmt=DocumentFormat.URL,
    )

    return DocumentUploadResponse(
        document_id=doc_id,
        status=DocumentStatus.UPLOADING,
        message="URL registered. Fetching and indexing started in the background."
    )


@router.get("", response_model=DocumentListResponse)
@limiter.limit("60 per minute")
async def list_documents(request: Request):
    """List all tracked documents and their statuses."""
    registry = get_document_registry()
    docs = await registry.list_documents()
    return DocumentListResponse(documents=docs, total=len(docs))


@router.get("/{document_id}", response_model=DocumentDetailResponse)
@limiter.limit("60 per minute")
async def get_document(request: Request, document_id: str):
    """Retrieve detailed document metadata, chunks, and review Markdown."""
    registry = get_document_registry()
    settings = get_settings()
    vector_store = get_vector_store()
    
    doc = await registry.get_document(document_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    # Get chunks from Qdrant scroll API
    chunks = []
    try:
        scroll_res = vector_store.client.scroll(
            collection_name=settings.qdrant_collection,
            scroll_filter=Filter(
                must=[FieldCondition(key="document_id", match=MatchValue(value=document_id))]
            ),
            limit=200, # reasonable limit for detailed page preview
            with_payload=True,
            with_vectors=False,
        )
        points = scroll_res[0]
        # Sort chunks by their index
        points.sort(key=lambda p: p.payload.get("chunk_index", 0) if p.payload else 0)
        
        chunks = [
            ChunkResponse(
                chunk_id=str(p.id),
                chunk_index=p.payload.get("chunk_index", 0),
                text=p.payload.get("text", ""),
                section_heading=p.payload.get("section_heading", ""),
                token_count=len(p.payload.get("text", "").split()) // 3 * 4, # estimate
                has_embedding=True,
                has_table_data=bool(p.payload.get("table_data")),
            )
            for p in points
        ]
    except Exception as e:
        logger.error("Failed to scroll chunks from Qdrant for document %s: %s", document_id, e)

    # Load review metadata markdown if it exists
    metadata_markdown = ""
    md_path = settings.get_metadata_path() / f"{document_id}.md"
    if md_path.exists():
        try:
            metadata_markdown = md_path.read_text(encoding="utf-8")
        except Exception as e:
            logger.error("Failed to read metadata markdown file: %s", e)

    return DocumentDetailResponse(
        document=doc,
        chunks=chunks,
        metadata_markdown=metadata_markdown,
        table_data=doc.tables,
    )


@router.delete("/{document_id}")
@limiter.limit("20 per minute")
async def delete_document(request: Request, document_id: str):
    """
    Delete a document completely.
    Deletes:
    - Registry entry
    - Uploaded file from server storage
    - Generated metadata Markdown file
    - Indexed vectors from Qdrant
    """
    registry = get_document_registry()
    settings = get_settings()
    vector_store = get_vector_store()
    
    doc = await registry.get_document(document_id)
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Document with ID '{document_id}' not found."
        )

    # 1. Delete vectors from Qdrant
    try:
        await vector_store.delete_by_document(document_id)
    except Exception as e:
        logger.error("Qdrant delete error for document %s: %s", document_id, e)

    # 2. Delete uploaded file from server storage
    if doc.stored_filename:
        try:
            file_path = safe_join_path(settings.get_upload_path(), doc.stored_filename)
            if file_path.exists():
                file_path.unlink()
        except Exception as e:
            logger.error("Failed to delete stored file %s: %s", doc.stored_filename, e)

    # 3. Delete metadata Markdown file
    try:
        md_path = settings.get_metadata_path() / f"{document_id}.md"
        if md_path.exists():
            md_path.unlink()
    except Exception as e:
        logger.error("Failed to delete metadata markdown file for %s: %s", document_id, e)

    # 4. Remove from DocumentRegistry
    await registry.delete_document(document_id)

    return {"message": f"Document '{document_id}' deleted successfully."}
