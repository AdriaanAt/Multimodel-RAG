"""
Visualization routes.

Provides an endpoint to generate and execute data visualization code
for tabular data extracted from documents.
"""

import logging

from fastapi import APIRouter, HTTPException

from app.models.visualization import VisualizeRequest, VisualizeResponse
from app.services.visualization_service import get_visualization_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/visualize")


@router.post("", response_model=VisualizeResponse)
async def create_visualization(body: VisualizeRequest) -> VisualizeResponse:
    """Generate and execute matplotlib/seaborn code for tabular data.

    Takes structured table data and a user's natural language prompt,
    sends to Groq to generate visualization code, executes it with a
    60-second timeout, and returns a base64-encoded PNG image.
    """
    service = get_visualization_service()
    response = await service.generate_and_execute(
        table_data=body.table_data,
        user_prompt=body.user_prompt,
        document_title=body.document_title,
    )

    if response.error and not response.image_base64:
        raise HTTPException(status_code=500, detail=response.error)

    return response
