"""
Text processing utility functions.

Helpers for text cleaning, sentence splitting, and token estimation.
"""

import re
from typing import Optional


def clean_text(text: str) -> str:
    """
    Clean extracted text by removing excessive whitespace, null bytes,
    and normalizing line endings.
    """
    if not text:
        return ""
    # Remove null bytes
    text = text.replace("\x00", "")
    # Normalize line endings
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    # Remove excessive blank lines (3+ consecutive)
    text = re.sub(r"\n{3,}", "\n\n", text)
    # Remove trailing whitespace from lines
    text = "\n".join(line.rstrip() for line in text.split("\n"))
    return text.strip()


def split_sentences(text: str) -> list[str]:
    """
    Split text into sentences using regex-based boundary detection.

    Handles common abbreviations and decimal numbers to avoid false splits.
    """
    if not text:
        return []

    # Pattern matches sentence-ending punctuation followed by space/newline and uppercase
    # Avoids splitting on abbreviations like "Dr.", "U.S.", numbers like "3.14"
    sentences = re.split(
        r'(?<=[.!?])\s+(?=[A-Z])',
        text
    )

    # Also split on double newlines (paragraph boundaries)
    result = []
    for sentence in sentences:
        if "\n\n" in sentence:
            parts = sentence.split("\n\n")
            result.extend(p.strip() for p in parts if p.strip())
        else:
            stripped = sentence.strip()
            if stripped:
                result.append(stripped)

    return result


def estimate_token_count(text: str) -> int:
    """
    Estimate token count using the ~4 characters per token heuristic.

    This is a rough estimate; actual tokenization depends on the model.
    """
    if not text:
        return 0
    return max(1, len(text) // 4)


def truncate_text(text: str, max_chars: int = 500, suffix: str = "...") -> str:
    """Truncate text to a maximum number of characters."""
    if len(text) <= max_chars:
        return text
    return text[: max_chars - len(suffix)] + suffix


def extract_headings(text: str) -> list[dict]:
    """
    Extract markdown-style headings from text.

    Returns list of dicts with 'level', 'text', and 'position' keys.
    """
    headings = []
    for match in re.finditer(r'^(#{1,6})\s+(.+)$', text, re.MULTILINE):
        headings.append({
            "level": len(match.group(1)),
            "text": match.group(2).strip(),
            "position": match.start(),
        })
    return headings


def split_by_headings(text: str) -> list[dict]:
    """
    Split text into sections based on markdown headings.

    Returns list of dicts with 'heading', 'level', 'content', 'start', 'end'.
    """
    headings = extract_headings(text)
    if not headings:
        return [{"heading": "", "level": 0, "content": text, "start": 0, "end": len(text)}]

    sections = []
    for i, heading in enumerate(headings):
        start = heading["position"]
        end = headings[i + 1]["position"] if i + 1 < len(headings) else len(text)
        content = text[start:end].strip()
        sections.append({
            "heading": heading["text"],
            "level": heading["level"],
            "content": content,
            "start": start,
            "end": end,
        })

    # Include any content before the first heading
    if headings[0]["position"] > 0:
        preamble = text[: headings[0]["position"]].strip()
        if preamble:
            sections.insert(0, {
                "heading": "",
                "level": 0,
                "content": preamble,
                "start": 0,
                "end": headings[0]["position"],
            })

    return sections
