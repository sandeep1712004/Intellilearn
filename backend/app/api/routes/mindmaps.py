
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.document_pipeline import generate_mindmap


router = APIRouter(
    prefix="/mindmaps",
    tags=["mindmaps"],
)


class MindMapRequest(BaseModel):
    source_id: str = Field(min_length=1)
    learning_mode: Literal[
        "kid",
        "student",
        "technical",
    ] = "student"


@router.post("/generate")
def create_mindmap(payload: MindMapRequest):
    try:
        result = generate_mindmap(
            source_id=payload.source_id,
            learning_mode=payload.learning_mode,
        )

        return {
            "status": "success",
            "mindmap": result,
        }

    except KeyError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Mind-map generation failed: {exc}",
        ) from exc
