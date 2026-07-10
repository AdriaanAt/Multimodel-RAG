"""
Visualization Service.

Generates matplotlib/seaborn code via Groq, executes it in a sandboxed
subprocess with a 60-second timeout, and returns a base64-encoded PNG.
"""

import asyncio
import base64
import logging
import os
import subprocess
import sys
import tempfile
import textwrap
from pathlib import Path
from typing import Optional

from app.config import get_settings
from app.models.visualization import TableData, VisualizeResponse
from app.services.llm_service import get_llm_service
from app.services.prompt_manager import get_prompt_manager

logger = logging.getLogger(__name__)


class VisualizationService:
    """Service for generating and executing data visualization code."""

    def __init__(self):
        self.settings = get_settings()
        self.llm_service = get_llm_service()

    async def generate_and_execute(
        self,
        table_data: TableData,
        user_prompt: str = "",
        document_title: str = "",
    ) -> VisualizeResponse:
        """Generate visualization code via Groq, execute it, and return the result.

        Args:
            table_data: Structured table data to visualize.
            user_prompt: User's natural language description of desired chart.
            document_title: Title of the source document.

        Returns:
            VisualizeResponse with base64 image and generated code.
        """
        try:
            truncated_rows = table_data.rows[:50]
            if len(table_data.rows) > 50:
                truncated_rows.append([f"... ({len(table_data.rows) - 50} more rows)"])

            prompt_manager = get_prompt_manager()
            prompt = prompt_manager.render_template(
                name="visualization_assistance",
                headers=str(table_data.headers),
                rows=str(truncated_rows),
                user_prompt=user_prompt or f"Visualize the data from {document_title or 'the document'}",
            )

            system_message = "You are a data visualization expert. Generate clean, working matplotlib/seaborn code."

            code, _ = await asyncio.wait_for(
                self.llm_service.generate(
                    prompt=prompt,
                    system_message=system_message,
                    max_tokens=2048,
                    temperature=0.2,
                ),
                timeout=45,
            )

            code = self._clean_code(code)

            image_base64 = self._execute_code(code, table_data)

            return VisualizeResponse(
                image_base64=image_base64,
                code_generated=code,
            )

        except Exception as e:
            logger.exception("Visualization generation failed")
            return VisualizeResponse(
                error=str(e),
                code_generated="",
            )

    def _clean_code(self, code: str) -> str:
        """Extract Python code from LLM response, stripping markdown fences."""
        lines = code.strip().split("\n")
        clean_lines = []
        in_fence = False
        for line in lines:
            if line.strip().startswith("```"):
                in_fence = not in_fence
                continue
            if not in_fence:
                clean_lines.append(line)
        return "\n".join(clean_lines).strip()

    def _execute_code(self, code: str, table_data: TableData) -> str:
        """Execute generated Python code in a subprocess with timeout.

        The code is prefixed with the table data as a pandas DataFrame,
        then run in a temp directory with a 60-second timeout.

        Args:
            code: The generated matplotlib/seaborn code.
            table_data: The table data to inject as a DataFrame.

        Returns:
            Base64-encoded PNG image string.
        """
        # Build the full script: inject table data as DataFrame, then user's code
        headers_json = str(table_data.headers)
        rows_json = str(table_data.rows)

        preamble = textwrap.dedent(f"""\
        import matplotlib
        matplotlib.use('Agg')
        import pandas as pd
        import matplotlib.pyplot as plt
        import seaborn as sns

        df = pd.DataFrame({rows_json}, columns={headers_json})
        for col in df.columns:
            try:
                df[col] = pd.to_numeric(df[col])
            except (ValueError, TypeError):
                pass

        """)

        full_code = preamble + "\n" + code

        with tempfile.TemporaryDirectory() as tmpdir:
            script_path = Path(tmpdir) / "viz_script.py"
            script_path.write_text(full_code, encoding="utf-8")

            try:
                result = subprocess.run(
                    [sys.executable, str(script_path)],
                    capture_output=True,
                    text=True,
                    timeout=60,
                    cwd=tmpdir,
                    env={**os.environ, "PYTHONIOENCODING": "utf-8"},
                )

                if result.returncode != 0:
                    error_msg = result.stderr.strip() or "Unknown error"
                    logger.error("Visualization subprocess failed: %s", error_msg)
                    raise RuntimeError(f"Code execution failed: {error_msg}")

                output = result.stdout.strip()
                if not output:
                    raise RuntimeError("No output generated by the visualization code")

                return output

            except subprocess.TimeoutExpired:
                logger.error("Visualization subprocess timed out after 15 seconds")
                raise RuntimeError("Visualization timed out after 15 seconds")


_visualization_service: Optional[VisualizationService] = None


def get_visualization_service() -> VisualizationService:
    """Get the singleton visualization service instance."""
    global _visualization_service
    if _visualization_service is None:
        _visualization_service = VisualizationService()
    return _visualization_service
