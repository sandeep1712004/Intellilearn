
from __future__ import annotations

import json
import re
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urljoin, urlparse
from uuid import uuid4

import httpx
from bs4 import BeautifulSoup

from fastapi import (
    APIRouter,
    File,
    Form,
    HTTPException,
    UploadFile,
)
from pydantic import BaseModel, HttpUrl

from app.core.config import settings
from app.services.url_safety import validate_public_url
from app.services.document_pipeline import (
    ingest_file,
    list_sources,
    generate_summary,
    get_source,
)

router = APIRouter(prefix="/sources", tags=["sources"])

ALLOWED_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".txt",
    ".md",
    ".markdown",
}

MAX_WEB_BYTES = 5 * 1024 * 1024
MAX_REDIRECTS = 5
REQUEST_TIMEOUT = 20.0

DATA_DIR = Path("storage/knowledge")
REGISTRY_PATH = DATA_DIR / "sources.json"


class URLSourceRequest(BaseModel):
    url: HttpUrl


# ============================================================
# URL VALIDATION
# ============================================================

def _check_url(url: str, source_type: str) -> dict:
    result = validate_public_url(url)

    if not result["allowed"]:
        raise HTTPException(
            status_code=400,
            detail=result["message"],
        )

    host = (urlparse(url).hostname or "").lower()

    if source_type == "video":
        allowed_domains = (
            "youtube.com",
            "youtu.be",
        )

        if not any(
            host == domain or host.endswith("." + domain)
            for domain in allowed_domains
        ):
            raise HTTPException(
                status_code=400,
                detail=(
                    "Currently, only public YouTube videos "
                    "with accessible transcripts are supported."
                ),
            )

    return {
        "url": url,
        "host": host,
    }


@router.post("/validate-url")
def validate_url(payload: URLSourceRequest):
    result = _check_url(str(payload.url), "link")

    return {
        "status": "validated",
        "source_type": "link",
        "message": "The URL passed preliminary safety validation.",
        "url": result["url"],
    }


# ============================================================
# REGISTRY METADATA UPDATE
# ============================================================

def _update_source_metadata(
    source_id: str,
    source_type: str,
    source_url: str,
    title: str | None = None,
) -> None:

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    if REGISTRY_PATH.exists():
        try:
            records = json.loads(
                REGISTRY_PATH.read_text(encoding="utf-8")
            )
        except (json.JSONDecodeError, OSError):
            records = []
    else:
        records = []

    for item in records:
        if item.get("id") == source_id:
            item["type"] = source_type
            item["url"] = source_url

            if title:
                item["name"] = title

            break

    REGISTRY_PATH.write_text(
        json.dumps(
            records,
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


# ============================================================
# TEMPORARY TEXT INGESTION
# ============================================================


def _ingest_text_source(
    text: str,
    source_name: str,
    source_type: str,
    source_url: str,
) -> dict:

    if not text.strip():
        raise ValueError(
            "No readable text was extracted from this source."
        )

    upload_dir = Path(settings.UPLOAD_DIR)
    upload_dir.mkdir(parents=True, exist_ok=True)

    temp_path = upload_dir / f"{uuid4().hex}.txt"

    try:
        temp_path.write_text(text, encoding="utf-8")

        # Always pass a supported filename extension.
        record = ingest_file(
            temp_path,
            temp_path.name,
        )

        # Restore the human-readable source title.
        _update_source_metadata(
            source_id=record["id"],
            source_type=source_type,
            source_url=source_url,
            title=source_name,
        )

        updated = get_source(record["id"])
        return updated or record

    finally:
        temp_path.unlink(missing_ok=True)



# ============================================================
# PUBLIC WEBPAGE EXTRACTION
# ============================================================

def _fetch_public_page(url: str) -> tuple[str, str]:

    current_url = url

    headers = {
        "User-Agent": (
            "IntelliLearnAI/1.0 "
            "(public educational content reader)"
        )
    }

    with httpx.Client(
        timeout=REQUEST_TIMEOUT,
        follow_redirects=False,
        headers=headers,
    ) as client:

        for _ in range(MAX_REDIRECTS + 1):

            # Validate every redirect destination.
            validation = validate_public_url(current_url)

            if not validation["allowed"]:
                raise ValueError(
                    "A redirect destination failed public URL safety validation."
                )

            response = client.get(
                current_url,
            )

            if response.is_redirect:

                location = response.headers.get("location")

                if not location:
                    raise ValueError(
                        "The webpage returned an invalid redirect."
                    )

                current_url = urljoin(
                    current_url,
                    location,
                )

                continue

            response.raise_for_status()

            content_type = response.headers.get(
                "content-type",
                "",
            ).lower()

            if "text/html" not in content_type:
                raise ValueError(
                    "The URL did not return an HTML webpage."
                )

            if len(response.content) > MAX_WEB_BYTES:
                raise ValueError(
                    "The webpage exceeds the 5 MB extraction limit."
                )

            soup = BeautifulSoup(
                response.text,
                "html.parser",
            )

            for element in soup(
                ["script", "style", "nav", "footer", "header", "noscript"]
            ):
                element.decompose()

            title = (
                soup.title.get_text(" ", strip=True)
                if soup.title
                else urlparse(current_url).netloc
            )

            main = (
                soup.find("article")
                or soup.find("main")
                or soup.body
                or soup
            )

            text = main.get_text(
                separator="\n",
                strip=True,
            )

            # Normalize excessive blank lines.
            text = re.sub(
                r"\n{3,}",
                "\n\n",
                text,
            )

            if len(text) < 100:
                raise ValueError(
                    "The webpage contains insufficient readable text."
                )

            return title, text

    raise ValueError(
        "The webpage exceeded the maximum redirect limit."
    )


@router.post("/links")
def register_link(payload: URLSourceRequest):

    url = str(payload.url)

    _check_url(url, "link")

    try:
        title, text = _fetch_public_page(url)

        record = _ingest_text_source(
            text=text,
            source_name=title,
            source_type="link",
            source_url=url,
        )

        return {
            **record,
            "status": "indexed",
            "message": (
                "Public webpage extracted, embedded and indexed successfully."
            ),
        }

    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=422,
            detail=(
                f"The webpage returned HTTP "
                f"{exc.response.status_code}."
            ),
        )

    except httpx.RequestError:
        raise HTTPException(
            status_code=422,
            detail="Could not connect to the public webpage.",
        )

    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Webpage ingestion failed: {exc}",
        )


# ============================================================
# YOUTUBE VIDEO TRANSCRIPT EXTRACTION
# ============================================================

def _extract_youtube_video_id(url: str) -> str:

    parsed = urlparse(url)

    host = (parsed.hostname or "").lower()

    if host == "youtu.be":
        video_id = parsed.path.strip("/").split("/")[0]

    elif host.endswith("youtube.com"):
        if parsed.path == "/watch":
            from urllib.parse import parse_qs

            video_id = parse_qs(
                parsed.query
            ).get("v", [""])[0]

        else:
            parts = parsed.path.strip("/").split("/")

            if len(parts) >= 2 and parts[0] in {
                "embed",
                "shorts",
                "live",
            }:
                video_id = parts[1]
            else:
                video_id = ""

    else:
        video_id = ""

    if not re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id):
        raise ValueError(
            "Could not identify a valid YouTube video ID."
        )

    return video_id




def _extract_youtube_transcript(url: str) -> tuple[str, str]:
    video_id = _extract_youtube_video_id(url)

    try:
        from youtube_transcript_api import YouTubeTranscriptApi
    except ImportError as exc:
        raise RuntimeError(
            "Install youtube-transcript-api."
        ) from exc

    try:
        api = YouTubeTranscriptApi()

        # Try English first, then Hindi.
        transcript = api.fetch(
            video_id,
            languages=["en", "hi"],
        )

        lines = []

        for snippet in transcript.snippets:
            timestamp = float(snippet.start)
            minutes = int(timestamp // 60)
            seconds = int(timestamp % 60)

            lines.append(
                f"[Timestamp {minutes:02d}:{seconds:02d}] "
                f"{snippet.text}"
            )

        text = "\n".join(lines)

        if not text.strip():
            raise ValueError("The transcript is empty.")

        return f"YouTube video {video_id}", text

    except Exception as exc:
        raise ValueError(
            f"YouTube transcript retrieval failed "
            f"({type(exc).__name__}): {str(exc)[:500]}"
        ) from exc



@router.post("/videos")
def register_video(payload: URLSourceRequest):

    url = str(payload.url)

    _check_url(url, "video")

    try:
        title, transcript = _extract_youtube_transcript(url)

        record = _ingest_text_source(
            text=transcript,
            source_name=title,
            source_type="video",
            source_url=url,
        )

        return {
            **record,
            "status": "indexed",
            "message": (
                "YouTube transcript extracted, embedded "
                "and indexed successfully."
            ),
        }

    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Video ingestion failed: {exc}",
        )


# ============================================================
# DOCUMENT UPLOAD
# ============================================================

@router.post("/documents")
async def upload_document(
    file: UploadFile = File(...),
    source_name: str | None = Form(default=None),
):

    original_name = Path(
        file.filename or ""
    ).name

    extension = Path(
        original_name
    ).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=(
                "Unsupported file type. Upload PDF, DOCX, "
                "TXT, MD, or Markdown files."
            ),
        )

    max_bytes = (
        settings.MAX_UPLOAD_MB * 1024 * 1024
    )

    content = await file.read(
        max_bytes + 1
    )

    if not content:
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is empty.",
        )

    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=(
                f"File exceeds the "
                f"{settings.MAX_UPLOAD_MB} MB upload limit."
            ),
        )

    upload_dir = Path(
        settings.UPLOAD_DIR
    )

    upload_dir.mkdir(
        parents=True,
        exist_ok=True,
    )

    stored_name = (
        f"{uuid4().hex}{extension}"
    )

    destination = (
        upload_dir / stored_name
    )

    destination.write_bytes(content)

    display_name = (
        source_name.strip()
        if source_name and source_name.strip()
        else original_name
    )

    try:
        indexed = ingest_file(
            destination,
            display_name,
        )

    except RuntimeError as exc:
        destination.unlink(missing_ok=True)

        raise HTTPException(
            status_code=503,
            detail=str(exc),
        )

    except Exception as exc:
        destination.unlink(missing_ok=True)

        raise HTTPException(
            status_code=422,
            detail=f"Document processing failed: {exc}",
        )

    finally:
        destination.unlink(missing_ok=True)

    return {
        **indexed,
        "status": "indexed",
        "stored_filename": stored_name,
        "size_bytes": len(content),
        "message": (
            f"Document extracted, embedded and indexed: "
            f"{indexed['page_count']} page(s), "
            f"{indexed['chunk_count']} searchable chunks."
        ),
    }


# ============================================================
# LIST ALL SOURCES - REFRESH API
# ============================================================

@router.get("")
def get_sources():

    sources = list_sources()

    return {
        "sources": sources,
        "total": len(sources),
    }


# ============================================================
# GENERATE SUMMARY
# ============================================================

@router.post("/{source_id}/analyze")
def analyze_source(source_id: str):

    if not get_source(source_id):
        raise HTTPException(
            status_code=404,
            detail="Source not found.",
        )

    try:
        summary = generate_summary(
            source_id
        )

        return {
            "source_id": source_id,
            "status": "analyzed",
            "summary": summary,
        }

    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        )

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Analysis failed: {exc}",
        )
