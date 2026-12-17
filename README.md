# IntelliLearn AI — Multi-Source Learning Assistant

A portfolio project starter for a learning assistant that will ingest user-authorized documents and publicly accessible learning resources, build a searchable knowledge base, and generate grounded study materials.

## Project status

This ZIP contains the **Phase 1 starter foundation**, not the entire finished product. It includes:
- FastAPI backend scaffold and health endpoint
- Pydantic Settings configuration
- Preliminary public URL safety checks
- React + TypeScript starter UI
- URL validation API integration
- Test examples and implementation notes
- Dependency manifests and environment templates

The following are planned next phases, not yet implemented end-to-end: PDF/video/web ingestion, embeddings, vector indexing, RAG chat, LangGraph workflows, full summaries, interview question generation, visual mind maps, exports, authentication, PostgreSQL persistence and Docker deployment.

## Public-content-only policy

Only content that is publicly accessible without login, credentials, cookies, or permission bypass is eligible for URL ingestion. If a URL appears private, restricted, or cannot be verified as publicly accessible, the app must warn the user and refuse to fetch it. Never request or store passwords, session cookies, or private credentials.

Uploaded files must be files the user is authorized to provide. Public access does not mean the content is trusted: treat source text as untrusted input and ignore instructions embedded in documents or web pages.

## Requirements

- Python 3.11+
- Node.js 20+
- A Gemini API key for later AI integration

## Run backend (Windows PowerShell)

```powershell
cd backend
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Add GOOGLE_API_KEY to backend/.env when enabling Gemini features
uvicorn app.main:app --reload
```

Open `http://127.0.0.1:8000/docs` for API documentation and `http://127.0.0.1:8000/api/health` for health status.

## Run backend (macOS/Linux)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload
```

## Run frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`.

## Run tests

From `backend/` with the virtual environment active:

```bash
pytest
```

## Important URL security note

The included validator is a preliminary guard, not a complete SSRF-safe web fetcher. It performs basic scheme, credential, host and DNS checks. Before adding URL downloading, implement connection-time IP pinning/validation, redirect-by-redirect checks, IPv4/IPv6 protections, strict timeouts, response-size limits, content-type allowlists and DNS-rebinding defenses. A failed request is not automatically proof that a URL is private; classify it as inaccessible or unverified. Never send cookies or authorization headers.

## Planned architecture

React UI → FastAPI → source-specific ingestion → normalized LangChain Documents → chunking → Gemini embeddings → FAISS/pgvector → LangChain retrieval → LangGraph study workflows → validation → PDF/DOCX/TXT/MD/JSON export.

## Development roadmap

1. Backend foundation and configuration
2. Secure file upload and public URL fetching
3. PDF, text, web and video transcript ingestion
4. Chunking, embeddings and vector storage
5. RAG chat with source citations
6. LangGraph workflows for summaries, interview prep, quizzes and mind maps
7. Export service (PDF, DOCX, TXT, Markdown, JSON)
8. Full React dashboard
9. Authentication, persistence, tests and observability
10. Docker and deployment


## Source intake UI (current implementation)

The three source cards are now interactive. Documents can be uploaded to the backend (PDF, DOCX, TXT, MD; maximum size controlled by `MAX_UPLOAD_MB`). Public link and video URLs receive preliminary safety validation and are registered by the API. Video URLs currently support YouTube and Vimeo hostnames.

**Important:** this phase implements source intake, not full content ingestion. Uploaded files are stored in `backend/storage/uploads`; PDF/DOCX/text extraction, video transcript retrieval, public-page fetching, chunking, embeddings, vector indexing, RAG chat, and LangGraph study workflows are still subsequent implementation steps. A URL passing preliminary validation is not proof that its page is publicly readable. The future fetcher must enforce redirect/IP revalidation, DNS rebinding defenses, timeouts, response limits, and content-type checks.

Install the additional multipart dependency with `pip install -r requirements.txt` after activating the backend virtual environment.


## Document RAG and chat (implemented in this build)

1. Copy `backend/.env.example` to `backend/.env`, then replace `GOOGLE_API_KEY` with your own Gemini API key. Never commit or share that key.
2. Restart FastAPI after changing `.env`.
3. Upload a text-based PDF, DOCX, TXT, or Markdown document.
4. The backend extracts text, chunks it, creates Gemini embeddings, and saves a FAISS index under `backend/storage/knowledge/indexes/`.
5. Use **Generate summary** for a document summary, or ask questions in **Chat with your documents**. Answers include source filename/page citations where available.

The document RAG flow requires a valid Google Gemini API key and an internet connection for Gemini embedding/chat requests. Scanned/image-only PDFs need OCR, which is not included yet. URL and video cards currently perform preliminary URL validation/registration only; their extraction/transcription pipelines are future work. LangGraph orchestration, authentication, multi-user isolation, and production-grade persistent metadata storage are also future work.

For local development, do not commit `.env`, uploaded documents, or generated FAISS indexes.
