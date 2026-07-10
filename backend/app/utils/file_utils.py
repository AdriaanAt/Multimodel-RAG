"""
Secure file utility functions.

All file operations go through these helpers to enforce:
- Path traversal prevention
- Extension allowlist validation
- Magic bytes verification
- UUID-based stored filenames
"""

import os
import uuid
import hashlib
from pathlib import Path
from typing import Optional

import magic

from app.config import get_settings

# Allowlist of permitted file extensions and their MIME types
ALLOWED_EXTENSIONS: dict[str, list[str]] = {
    ".pdf": ["application/pdf"],
    ".docx": [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    ".md": ["text/plain", "text/markdown", "text/x-markdown"],
    ".txt": ["text/plain"],
    ".csv": ["text/plain", "text/csv", "application/csv"],
    ".html": ["text/html", "text/plain"],
    ".htm": ["text/html", "text/plain"],
}

MAX_FILENAME_LENGTH = 255


def validate_file_extension(filename: str) -> str:
    """
    Validate file extension against allowlist.

    Returns the normalized extension.
    Raises ValueError if extension is not allowed.
    """
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        allowed = ", ".join(ALLOWED_EXTENSIONS.keys())
        raise ValueError(
            f"File extension '{ext}' is not allowed. Allowed extensions: {allowed}"
        )
    return ext


def validate_file_content(file_bytes: bytes, expected_extension: str) -> bool:
    """
    Validate file content using magic bytes to ensure it matches the expected type.

    Returns True if valid.
    Raises ValueError if content doesn't match.
    """
    detected_mime = magic.from_buffer(file_bytes[:8192], mime=True)
    allowed_mimes = ALLOWED_EXTENSIONS.get(expected_extension, [])

    if detected_mime not in allowed_mimes:
        # Allow text/plain as a fallback for text-based formats
        if detected_mime == "text/plain" and expected_extension in (
            ".md", ".txt", ".csv", ".html", ".htm",
        ):
            return True
        raise ValueError(
            f"File content type '{detected_mime}' does not match "
            f"expected extension '{expected_extension}'. "
            f"Expected MIME types: {allowed_mimes}"
        )
    return True


def validate_file_size(file_size: int) -> bool:
    """
    Validate file size against configured maximum.

    Raises ValueError if file is too large.
    """
    settings = get_settings()
    max_bytes = settings.max_file_size_mb * 1024 * 1024
    if file_size > max_bytes:
        raise ValueError(
            f"File size ({file_size / (1024*1024):.1f} MB) exceeds "
            f"maximum allowed size ({settings.max_file_size_mb} MB)."
        )
    return True


def generate_stored_filename(original_filename: str) -> str:
    """
    Generate a UUID-based stored filename preserving the original extension.

    This prevents path traversal and filename collision attacks.
    """
    ext = Path(original_filename).suffix.lower()
    return f"{uuid.uuid4().hex}{ext}"


def safe_join_path(base_dir: Path, filename: str) -> Path:
    """
    Safely join a base directory with a filename, preventing path traversal.

    Uses os.path.basename to strip any directory components from the filename.
    Verifies the resolved path is within the base directory.

    Raises ValueError if the path escapes the base directory.
    """
    # Strip any directory components — prevent traversal sequences
    safe_name = os.path.basename(filename)
    if not safe_name:
        raise ValueError("Invalid filename after sanitization.")

    full_path = (base_dir / safe_name).resolve()
    base_resolved = base_dir.resolve()

    # Enforce directory boundary with trailing separator check
    if not str(full_path).startswith(str(base_resolved) + os.sep) and full_path != base_resolved:
        raise ValueError("Path traversal detected: file path escapes base directory.")

    return full_path


def compute_content_hash(content: str) -> str:
    """Compute a SHA-256 hash of content for caching purposes."""
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def get_document_id() -> str:
    """Generate a unique document ID."""
    return uuid.uuid4().hex[:16]
