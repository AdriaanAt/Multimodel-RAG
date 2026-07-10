"""
Prompt Manager Service.

Loads, renders, and manages Markdown prompt templates from the prompts/ directory.
Supports dynamic template variables and hot-reloading.
"""

import logging
import os
import re
from pathlib import Path
from typing import Optional

from app.config import get_settings

logger = logging.getLogger(__name__)


class PromptManager:
    """Manages prompt templates stored as Markdown files."""

    def __init__(self):
        self.settings = get_settings()
        self._cache: dict[str, str] = {}
        self._mtimes: dict[str, float] = {}

    @property
    def prompts_dir(self) -> Path:
        return self.settings.get_prompts_path()

    def list_templates(self) -> list[dict]:
        """List all available prompt templates."""
        templates = []
        for f in sorted(self.prompts_dir.glob("*.md")):
            name = f.stem
            content = self._load_template(name)
            # Extract first line as description
            first_line = ""
            if content:
                lines = content.strip().split("\n")
                for line in lines:
                    stripped = line.strip().lstrip("#").strip()
                    if stripped:
                        first_line = stripped
                        break
            templates.append({
                "name": name,
                "filename": f.name,
                "description": first_line,
                "size": f.stat().st_size,
                "is_chat_skill": name not in self.BACKEND_ONLY_SKILLS,
            })
        return templates

    def get_template(self, name: str) -> Optional[str]:
        """Get raw template content by name."""
        return self._load_template(name)

    def render_template(
        self,
        name: str,
        context: str = "",
        query: str = "",
        chat_history: str = "",
        metadata: str = "",
        instructions: str = "",
        **kwargs,
    ) -> str:
        """
        Render a prompt template with variable substitution.

        Supported variables: {context}, {query}, {chat_history}, {metadata}, {instructions}
        Additional kwargs are also substituted.
        """
        template = self._load_template(name)
        if template is None:
            raise ValueError(f"Prompt template '{name}' not found.")

        variables = {
            "context": context,
            "query": query,
            "chat_history": chat_history,
            "metadata": metadata,
            "instructions": instructions,
            **kwargs,
        }

        rendered = template
        for key, value in variables.items():
            rendered = rendered.replace(f"{{{key}}}", str(value))

        return rendered

    def create_template(self, name: str, content: str) -> bool:
        """Create a new prompt template."""
        # Sanitize name: allow only alphanumeric, hyphens, underscores
        safe_name = re.sub(r'[^a-zA-Z0-9_-]', '', name)
        if not safe_name:
            raise ValueError("Invalid template name.")

        filepath = self.prompts_dir / f"{safe_name}.md"
        if filepath.exists():
            raise ValueError(f"Template '{safe_name}' already exists.")

        filepath.write_text(content, encoding="utf-8")
        self._cache.pop(safe_name, None)
        logger.info("Created prompt template '%s'", safe_name)
        return True

    def update_template(self, name: str, content: str) -> bool:
        """Update an existing prompt template."""
        safe_name = re.sub(r'[^a-zA-Z0-9_-]', '', name)
        filepath = self.prompts_dir / f"{safe_name}.md"
        if not filepath.exists():
            raise ValueError(f"Template '{safe_name}' does not exist.")

        filepath.write_text(content, encoding="utf-8")
        self._cache.pop(safe_name, None)
        self._mtimes.pop(safe_name, None)
        logger.info("Updated prompt template '%s'", safe_name)
        return True

    def delete_template(self, name: str) -> bool:
        """Delete a prompt template."""
        safe_name = re.sub(r'[^a-zA-Z0-9_-]', '', name)
        filepath = self.prompts_dir / f"{safe_name}.md"
        if not filepath.exists():
            raise ValueError(f"Template '{safe_name}' does not exist.")

        filepath.unlink()
        self._cache.pop(safe_name, None)
        self._mtimes.pop(safe_name, None)
        logger.info("Deleted prompt template '%s'", safe_name)
        return True

    def _load_template(self, name: str) -> Optional[str]:
        """Load template with hot-reload support (check mtime)."""
        safe_name = re.sub(r'[^a-zA-Z0-9_-]', '', name)
        filepath = self.prompts_dir / f"{safe_name}.md"

        if not filepath.exists():
            return None

        current_mtime = filepath.stat().st_mtime
        cached_mtime = self._mtimes.get(safe_name, 0)

        if safe_name in self._cache and current_mtime == cached_mtime:
            return self._cache[safe_name]

        content = filepath.read_text(encoding="utf-8")
        self._cache[safe_name] = content
        self._mtimes[safe_name] = current_mtime
        return content

    # --- Skill Library ---

    BACKEND_ONLY_SKILLS = {"metadata_generation", "visualization_assistance"}

    @staticmethod
    def _format_as_skill(content: str, title: str = "") -> str:
        """Strip template variable sections from a prompt, keeping only instructions.

        Removes:
        - The first H1 heading (title), since the skill block provides its own
        - Lines containing {variable} placeholders
        - Heading lines directly preceding a variable line
        - Response marker lines (## Your Answer, ## Response, etc.)
        """
        lines = content.split("\n")
        result: list[str] = []
        i = 0
        skipped_first_h1 = False

        while i < len(lines):
            line = lines[i]
            stripped = line.strip()

            # Skip the first H1 heading (it's used as the skill title instead)
            if not skipped_first_h1 and stripped.startswith("# ") and i < 3:
                skipped_first_h1 = True
                i += 1
                continue

            next_line = lines[i + 1] if i + 1 < len(lines) else ""
            next_stripped = next_line.strip()
            is_heading = stripped.startswith("#")

            if is_heading and "{" in next_stripped and "}" in next_stripped:
                i += 2
                continue

            if "{" in stripped and "}" in stripped:
                i += 1
                continue

            if stripped in (
                "## Your Answer", "## Response", "## Summary",
                "## Generated Code", "## Citations and References",
                "## Analysis", "## Generate Metadata",
            ):
                i += 1
                continue

            result.append(line)
            i += 1

        return "\n".join(result).strip()

    def load_all_as_skills(self, exclude_names: Optional[set[str]] = None) -> str:
        """Load all prompt templates as a consolidated skill library string.

        Each template is rendered as a skill block with its instructions.
        Template variable sections are stripped — the actual {context},
        {query}, and {chat_history} are provided separately by the caller.

        Args:
            exclude_names: Set of template names to exclude (e.g. backend-only prompts).
        """
        if exclude_names is None:
            exclude_names = self.BACKEND_ONLY_SKILLS

        skill_blocks: list[str] = []

        for f in sorted(self.prompts_dir.glob("*.md")):
            name = f.stem
            if name in exclude_names:
                continue

            raw = self._load_template(name)
            if not raw:
                continue

            lines = raw.strip().split("\n")
            title = name.replace("_", " ").title()
            for line in lines:
                s = line.strip()
                if s.startswith("# ") and not s.startswith("# Available"):
                    title = s.lstrip("# ").strip()
                    break

            instructions = self._format_as_skill(raw)
            block = (
                f"### Skill: {title}\n"
                f"{instructions}\n"
            )
            skill_blocks.append(block)

        if not skill_blocks:
            return ""

        header = (
            "## Available Skills\n\n"
            "You have access to the following skill instructions. "
            "Read the user's query carefully, then follow the instructions "
            "from the most relevant skill(s). You may combine multiple skills if appropriate.\n\n"
        )

        return header + "\n".join(skill_blocks)

    def list_chat_skills(self) -> list[dict]:
        """List templates that are available as chat skills (excludes backend-only prompts)."""
        templates = []
        for f in sorted(self.prompts_dir.glob("*.md")):
            name = f.stem
            if name in self.BACKEND_ONLY_SKILLS:
                continue
            content = self._load_template(name)
            first_line = ""
            if content:
                for line in content.strip().split("\n"):
                    stripped = line.strip().lstrip("#").strip()
                    if stripped:
                        first_line = stripped
                        break
            templates.append({
                "name": name,
                "filename": f.name,
                "description": first_line,
                "size": f.stat().st_size,
            })
        return templates


# Singleton
_prompt_manager: Optional[PromptManager] = None


def get_prompt_manager() -> PromptManager:
    """Get the singleton prompt manager instance."""
    global _prompt_manager
    if _prompt_manager is None:
        _prompt_manager = PromptManager()
    return _prompt_manager
