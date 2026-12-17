
import re
from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.document_pipeline import (
    answer_question,
    generate_mindmap,
    list_sources,
)

router = APIRouter(prefix="/chat", tags=["chat"])


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    source_ids: list[str] | None = None
    learning_mode: Literal["kid", "student", "technical"] = "student"


def detect_intent(question: str) -> str:
    """
    Detect whether the user wants a normal answer
    or a visual learning response.
    """

    text = question.lower()

    if re.search(
        r"\b(road\s*map|learning path|study path|"
        r"mind\s*map|mindmap|visual map|"
        r"flowchart|flow chart|workflow diagram|"
        r"visual workflow|draw a diagram|show a diagram)\b",
        text,
    ):
        return "visual"

    return "text"


@router.post("")
def chat(payload: ChatRequest):

    try:
        intent = detect_intent(payload.question)

        # ------------------------------------------------
        # VISUAL RESPONSE
        # ------------------------------------------------

        if intent == "visual":

            available_sources = list_sources()

            if payload.source_ids is not None:
                selected_sources = [
                    source
                    for source in available_sources
                    if source["id"] in payload.source_ids
                ]
            else:
                selected_sources = available_sources

            if not selected_sources:
                raise ValueError(
                    "No indexed source is available for visual generation."
                )

            # Current mind-map pipeline supports one source.
            # Use the first selected source.
            selected_source = selected_sources[0]

            mindmap = generate_mindmap(
                source_id=selected_source["id"],
                learning_mode=payload.learning_mode,
            )

            visualization_type = (
                "roadmap"
                if re.search(
                    r"\b(road\s*map|learning path|study path)\b",
                    payload.question.lower(),
                )
                else "mindmap"
            )

            citations = []
            seen = set()

            for node in mindmap["nodes"]:
                citation = node.get("citation") or {}

                if citation.get("source"):
                    key = (
                        citation.get("source"),
                        citation.get("page"),
                    )

                    if key not in seen:
                        seen.add(key)
                        citations.append({
                            "source": citation.get("source"),
                            "page": citation.get("page"),
                        })

            return {
                "response_type": "visual",
                "visualization_type": visualization_type,
                "answer": (
                    f"Here is your {visualization_type} "
                    f"generated from {selected_source['name']}."
                ),
                "citations": citations,
                "mindmap": mindmap,
            }

        # ------------------------------------------------
        # NORMAL RAG RESPONSE
        # ------------------------------------------------

        result = answer_question(
            payload.question,
            payload.source_ids,
        )

        return {
            "response_type": "text",
            **result,
        }

    except KeyError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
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
            detail=f"Chat failed: {exc}",
        ) from exc
