
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  type Node,
  type Edge,
} from "@xyflow/react";

import "@xyflow/react/dist/style.css";

import { toPng, toSvg } from "html-to-image";
import { jsPDF } from "jspdf";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  BookOpen,
  FileText,
  Link as LinkIcon,
  Video,
  ShieldAlert,
  Sparkles,
  UploadCloud,
  X,
  ArrowLeft,
  CheckCircle2,
  LoaderCircle,
  MessageCircle,
  Send,
  BrainCircuit,
  RefreshCw,
} from "lucide-react";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const API = "http://localhost:8000";

type SourceKind = "document" | "video" | "link";

type Source = {
  id: string;
  name: string;
  type?: SourceKind;
  status: string;
  page_count?: number;
  chunk_count?: number;
  summary?: string | null;
  url?: string;
};

type Citation = {
  source?: string;
  page?: number | null;
};

type Result = {
   status?: string;
  message?: string;
  detail?: string;
  id?: string;
  source_id?: string;
  summary?: string;
  answer?: string;
  citations?: Citation[];
  sources?: Source[];
  total?: number;

  response_type?: "text" | "visual";
  visualization_type?: "roadmap" | "mindmap";
  mindmap?: MindMapResponse;
};

type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  citations?: Citation[];
  mindmap?: MindMapResponse;
  mindmapNodes?: Node[];
  mindmapEdges?: Edge[];
  visualizationType?: "roadmap" | "mindmap";
};


type LearningMode = "kid" | "student" | "technical";

type MindMapNodeData = {
  label: string;
  description: string;
  citation?: Citation | null;
};

type MindMapApiNode = {
  id: string;
  label: string;
  description: string;
  parentId: string | null;
  citation?: Citation | null;
};

type MindMapResponse = {
  source_id: string;
  source_name: string;
  learning_mode: LearningMode;
  title: string;
  introduction: string;
  nodes: MindMapApiNode[];
  keyTakeaway: string;
};

type MindMapApiResult = {
  status: string;
  mindmap: MindMapResponse;
};

function ConceptNode({ data }: { data: MindMapNodeData }) {
  return (
    <div className="mindmap-node">
      <Handle type="target" position={Position.Top} />
      <strong>{data.label}</strong>
      <p>{data.description}</p>
      {data.citation?.source && (
        <small>
          {data.citation.source}
          {data.citation.page ? ` · Page ${data.citation.page}` : ""}
        </small>
      )}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const mindMapNodeTypes = { concept: ConceptNode };

async function readResponse(response: Response): Promise<Result> {
  const text = await response.text();

  let data: Result;

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("The backend returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      data.detail ||
        data.message ||
        `Request failed with status ${response.status}`
    );
  }

  return data;
}

export default function App() {
  const [active, setActive] = useState<SourceKind | null>(null);
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  const [busy, setBusy] = useState(false);

  const [sources, setSources] = useState<Source[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");

  const [summary, setSummary] = useState("");
  const [summarySource, setSummarySource] = useState("");

  const [analyzingId, setAnalyzingId] = useState("");

  const [question, setQuestion] = useState("");
  const [chatBusy, setChatBusy] = useState(false);

  const [chat, setChat] = useState<ChatMessage[]>([]);

  const fileRef = useRef<HTMLInputElement>(null);

  const [mindMapMode, setMindMapMode] = useState<LearningMode>("student");
  const [selectedSourceId, setSelectedSourceId] = useState("");
  const [mindMap, setMindMap] = useState<MindMapResponse | null>(null);
  const [mindMapNodes, setMindMapNodes] = useState<Node[]>([]);
  const [mindMapEdges, setMindMapEdges] = useState<Edge[]>([]);
  const [mindMapBusy, setMindMapBusy] = useState(false);
  const [mindMapError, setMindMapError] = useState("");
  const [selectedMindMapNode, setSelectedMindMapNode] =
    useState<MindMapNodeData | null>(null);
  const mindMapRef = useRef<HTMLDivElement>(null);


  // =========================================================
  // REFRESH SOURCES
  // =========================================================

  async function refreshSources(showLoading = true) {
    if (showLoading) {
      setRefreshing(true);
    }

    setRefreshError("");

    try {
      const response = await fetch(`${API}/api/sources`, {
        method: "GET",
        headers: {
          Accept: "application/json",
        },
      });

      const data = await readResponse(response);

      setSources(data.sources || []);

      return data.sources || [];
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : "Unable to retrieve sources.";

      setRefreshError(errorMessage);

      throw err;
    } finally {
      if (showLoading) {
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    void refreshSources(false).catch(() => {
      // The visible refresh error is maintained by refreshSources.
    });
  }, []);

  // =========================================================
  // SOURCE FORM
  // =========================================================

  function openSource(kind: SourceKind) {
    setActive(kind);
    setUrl("");
    setFile(null);
    setMessage("");
    setError(false);
  }

  function closeSource() {
    setActive(null);
    setMessage("");
    setError(false);
    setUrl("");
    setFile(null);
  }

  // =========================================================
  // ADD PUBLIC LINK / VIDEO
  // =========================================================

  async function submitUrl(e: FormEvent) {
    e.preventDefault();

    if (!active || active === "document" || busy) {
      return;
    }

    setBusy(true);
    setMessage("");
    setError(false);

    try {
      const endpoint =
        active === "video"
          ? "/api/sources/videos"
          : "/api/sources/links";

      const response = await fetch(`${API}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url }),
      });

      const data = await readResponse(response);

      setMessage(
        data.message ||
          "Source successfully extracted and indexed."
      );

      setUrl("");

      // Refresh immediately after successful ingestion.
      await refreshSources(false);

    } catch (err) {
      setError(true);

      setMessage(
        err instanceof Error
          ? err.message
          : "Unable to process this URL."
      );
    } finally {
      setBusy(false);
    }
  }

  // =========================================================
  // DOCUMENT UPLOAD
  // =========================================================

  async function uploadDocument(e: FormEvent) {
    e.preventDefault();

    if (!file || busy) {
      setError(true);
      setMessage("Choose a document first.");
      return;
    }

    setBusy(true);
    setMessage("");
    setError(false);

    try {
      const body = new FormData();

      body.append("file", file);

      const response = await fetch(
        `${API}/api/sources/documents`,
        {
          method: "POST",
          body,
        }
      );

      const data = await readResponse(response);

      setMessage(
        data.message ||
          "Document extracted, embedded and indexed."
      );

      setFile(null);

      if (fileRef.current) {
        fileRef.current.value = "";
      }

      await refreshSources(false);

    } catch (err) {
      setError(true);

      setMessage(
        err instanceof Error
          ? err.message
          : "Unable to process this document."
      );
    } finally {
      setBusy(false);
    }
  }

  // =========================================================
  // GENERATE PROFESSIONAL SUMMARY
  // =========================================================

  async function analyzeSource(source: Source) {
    if (analyzingId) {
      return;
    }

    setAnalyzingId(source.id);
    setSummary("");
    setSummarySource("");
    setError(false);
    setMessage("");

    try {
      const response = await fetch(
        `${API}/api/sources/${source.id}/analyze`,
        {
          method: "POST",
        }
      );

      const data = await readResponse(response);

      if (!data.summary) {
        throw new Error("The AI returned an empty summary.");
      }

      setSummary(data.summary);
      setSummarySource(source.name);

      await refreshSources(false);

    } catch (err) {
      setError(true);

      setMessage(
        err instanceof Error
          ? err.message
          : "Summary generation failed."
      );
    } finally {
      setAnalyzingId("");
    }
  }

  // =========================================================
  // CHAT WITH DOCUMENTS
  // =========================================================

  async function sendQuestion(e: FormEvent) {
    e.preventDefault();

    const trimmed = question.trim();

    if (!trimmed || chatBusy || sources.length === 0) {
      return;
    }

    setChat((items) => [
      ...items,
      {
        role: "user",
        text: trimmed,
      },
    ]);

    setQuestion("");
    setChatBusy(true);

    try {
      const response = await fetch(`${API}/api/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          question: trimmed,
        }),
      });

      const data = await readResponse(response);

      setChat((items) => [
        ...items,
        {
          role: "assistant",
          text: data.answer || "No answer returned.",
          citations: data.citations || [],
        },
      ]);

    } catch (err) {
      setChat((items) => [
        ...items,
        {
          role: "assistant",
          text:
            err instanceof Error
              ? err.message
              : "Unable to contact the backend.",
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  }


  // =========================================================
  // VISUAL MIND MAP
  // =========================================================

  async function generateVisualMindMap() {
    const sourceId = selectedSourceId || sources[0]?.id;

    if (!sourceId || mindMapBusy) {
      setMindMapError("Select an indexed source first.");
      return;
    }

    setMindMapBusy(true);
    setMindMapError("");
    setSelectedMindMapNode(null);

    try {
      const response = await fetch(`${API}/api/mindmaps/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source_id: sourceId,
          learning_mode: mindMapMode,
        }),
      });

      const text = await response.text();
      let payload: MindMapApiResult | { detail?: string };
      try {
        payload = text ? JSON.parse(text) : {};
      } catch {
        throw new Error("The backend returned an invalid mind-map response.");
      }

      if (!response.ok) {
        throw new Error(
          "detail" in payload && payload.detail
            ? payload.detail
            : `Mind-map generation failed (${response.status}).`
        );
      }

      if (!("mindmap" in payload) || !payload.mindmap) {
        throw new Error("The backend response did not contain a mind map.");
      }

      const result = payload.mindmap;
      if (!Array.isArray(result.nodes) || result.nodes.length === 0) {
        throw new Error("The AI did not return any mind-map nodes.");
      }

      const byId = new Map<string, MindMapApiNode>();
      for (const item of result.nodes) {
        if (!item.id || !item.label || !item.description || byId.has(item.id)) {
          throw new Error("The mind map contains invalid or duplicate nodes.");
        }
        byId.set(item.id, item);
      }

      const roots = result.nodes.filter((item) => item.parentId === null);
      if (roots.length !== 1) {
        throw new Error("The mind map must contain exactly one root node.");
      }

      const children = new Map<string, MindMapApiNode[]>();
      for (const item of result.nodes) {
        if (item.parentId !== null) {
          if (!byId.has(item.parentId)) {
            throw new Error(`Node "${item.label}" has an unknown parent.`);
          }
          const group = children.get(item.parentId) || [];
          group.push(item);
          children.set(item.parentId, group);
        }
      }

      let leafIndex = 0;
      const positions = new Map<string, { x: number; y: number }>();
      const visiting = new Set<string>();
      const visited = new Set<string>();

      function positionTree(id: string, depth: number): number {
        if (visiting.has(id)) {
          throw new Error("The mind map contains a cycle.");
        }
        if (visited.has(id)) {
          throw new Error("A node is connected more than once.");
        }

        visiting.add(id);
        const descendants = children.get(id) || [];
        let x: number;

        if (descendants.length === 0) {
          x = leafIndex * 280;
          leafIndex += 1;
        } else {
          const childX = descendants.map((child) =>
            positionTree(child.id, depth + 1)
          );
          x = (childX[0] + childX[childX.length - 1]) / 2;
        }

        positions.set(id, { x, y: depth * 210 });
        visiting.delete(id);
        visited.add(id);
        return x;
      }

      positionTree(roots[0].id, 0);
      if (visited.size !== result.nodes.length) {
        throw new Error("Some mind-map nodes are disconnected from the root.");
      }

      const flowNodes: Node[] = result.nodes.map((item) => ({
        id: item.id,
        type: "concept",
        position: positions.get(item.id) || { x: 0, y: 0 },
        data: {
          label: item.label,
          description: item.description,
          citation: item.citation || null,
        } satisfies MindMapNodeData,
      }));

      const flowEdges: Edge[] = result.nodes
        .filter((item) => item.parentId !== null)
        .map((item) => ({
          id: `${item.parentId}-${item.id}`,
          source: item.parentId as string,
          target: item.id,
          type: "smoothstep",
          animated: false,
        }));

      setMindMap(result);
      setMindMapNodes(flowNodes);
      setMindMapEdges(flowEdges);
    } catch (err) {
      setMindMapError(
        err instanceof Error ? err.message : "Unable to generate the mind map."
      );
    } finally {
      setMindMapBusy(false);
    }
  }

  function downloadTextFile(content: string, filename: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function exportMindMapImage(format: "png" | "svg") {
    if (!mindMapRef.current || !mindMap) return;

    try {
      const options = { backgroundColor: "#ffffff", pixelRatio: 2 };
      const dataUrl =
        format === "png"
          ? await toPng(mindMapRef.current, options)
          : await toSvg(mindMapRef.current, options);
      const anchor = document.createElement("a");
      anchor.href = dataUrl;
      anchor.download = `intellilearn-mindmap.${format}`;
      anchor.click();
    } catch (err) {
      setMindMapError(
        err instanceof Error ? `Export failed: ${err.message}` : "Image export failed."
      );
    }
  }

  async function exportMindMapPdf() {
    if (!mindMapRef.current || !mindMap) return;

    try {
      const image = await toPng(mindMapRef.current, {
        backgroundColor: "#ffffff",
        pixelRatio: 2,
      });
      const pdf = new jsPDF("landscape", "mm", "a4");
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imageProps = pdf.getImageProperties(image);
      const scale = Math.min(
        pageWidth / imageProps.width,
        pageHeight / imageProps.height
      );
      const width = imageProps.width * scale;
      const height = imageProps.height * scale;
      pdf.addImage(image, "PNG", (pageWidth - width) / 2, (pageHeight - height) / 2, width, height);
      pdf.save("intellilearn-mindmap.pdf");
    } catch (err) {
      setMindMapError(
        err instanceof Error ? `PDF export failed: ${err.message}` : "PDF export failed."
      );
    }
  }

  function exportMindMapJson() {
    if (!mindMap) return;
    downloadTextFile(
      JSON.stringify(mindMap, null, 2),
      "intellilearn-mindmap.json",
      "application/json"
    );
  }

  function exportMindMapMarkdown() {
    if (!mindMap) return;
    const byParent = new Map<string | null, MindMapApiNode[]>();
    for (const item of mindMap.nodes) {
      const group = byParent.get(item.parentId) || [];
      group.push(item);
      byParent.set(item.parentId, group);
    }

    const lines = [
      `# ${mindMap.title}`,
      "",
      mindMap.introduction,
      "",
    ];

    function writeBranch(parentId: string | null, depth: number) {
      for (const item of byParent.get(parentId) || []) {
        lines.push(`${"#".repeat(Math.min(depth + 2, 6))} ${item.label}`);
        lines.push("");
        lines.push(item.description);
        if (item.citation?.source) {
          lines.push(
            `Source: ${item.citation.source}${
              item.citation.page ? `, page ${item.citation.page}` : ""
            }`
          );
        }
        lines.push("");
        writeBranch(item.id, depth + 1);
      }
    }

    writeBranch(null, 0);
    lines.push("## Key takeaway", "", mindMap.keyTakeaway);
    downloadTextFile(lines.join("\n"), "intellilearn-mindmap.md", "text/markdown");
  }

  // =========================================================
  // DISPLAY HELPERS
  // =========================================================

  const sourceTitle =
    active === "document"
      ? "Upload a document"
      : active === "video"
        ? "Add a public video"
        : "Add a public link";

  const sourceDescription =
    active === "document"
      ? "Choose a learning document. It will be extracted, chunked, embedded and indexed."
      : active === "video"
        ? "Paste a publicly accessible YouTube video URL with an available transcript."
        : "Paste a publicly accessible article or documentation URL.";

  const sourceIcon = (kind?: SourceKind) => {
    if (kind === "video") return <Video size={19} />;
    if (kind === "link") return <LinkIcon size={19} />;
    return <FileText size={19} />;
  };

  // =========================================================
  // UI
  // =========================================================

  return (
    <main className="shell">

      {/* NAVIGATION */}

      <nav>
        <div className="brand">
          <div className="logo">
            <BookOpen size={21} />
          </div>

          <span>
            IntelliLearn <b>AI</b>
          </span>
        </div>

        <span className="pill">
          Public sources only
        </span>
      </nav>

      {/* HERO */}

      <section className="hero">
        <div className="eyebrow">
          <Sparkles size={15} />
          YOUR AI LEARNING WORKSPACE
        </div>

        <h1>
          Turn learning materials
          <br />
          <em>into understanding.</em>
        </h1>

        <p>
          Bring documents, tutorials, videos and public
          resources together. Ask questions and build study
          materials grounded in your sources.
        </p>
      </section>

      {/* SOURCE TYPE CARDS */}

      <section className="cards">

        <button
          className={`source-card ${
            active === "document" ? "selected" : ""
          }`}
          onClick={() => openSource("document")}
        >
          <FileText />
          <h3>Documents</h3>
          <p>PDF, DOCX, TXT and Markdown ingestion.</p>
          <span className="card-action">
            Upload document →
          </span>
        </button>

        <button
          className={`source-card ${
            active === "video" ? "selected" : ""
          }`}
          onClick={() => openSource("video")}
        >
          <Video />
          <h3>Videos</h3>
          <p>Transcript-based learning from accessible videos.</p>
          <span className="card-action">
            Add video URL →
          </span>
        </button>

        <button
          className={`source-card ${
            active === "link" ? "selected" : ""
          }`}
          onClick={() => openSource("link")}
        >
          <LinkIcon />
          <h3>Public links</h3>
          <p>Use public documentation and articles.</p>
          <span className="card-action">
            Add public link →
          </span>
        </button>

      </section>

      {/* SOURCE INTAKE */}

      <section className="panel" id="source-panel">

        {active ? (
          <>
            <div className="panel-title">

              <div>
                <button
                  className="back-button"
                  type="button"
                  onClick={closeSource}
                >
                  <ArrowLeft size={15} />
                  All source types
                </button>

                <h2>{sourceTitle}</h2>

                <p>{sourceDescription}</p>
              </div>

              <button
                className="icon-button"
                aria-label="Close"
                onClick={closeSource}
              >
                <X size={18} />
              </button>

            </div>

            {active === "document" ? (

              <form onSubmit={uploadDocument}>

                <label htmlFor="document-file">
                  Select document
                </label>

                <input
                  ref={fileRef}
                  id="document-file"
                  className="file-input"
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.markdown"
                  onChange={(e) =>
                    setFile(e.target.files?.[0] || null)
                  }
                />

                <div className="file-hint">
                  Supported: PDF, DOCX, TXT, MD
                </div>

                {file && (
                  <div className="selected-file">
                    <FileText size={17} />

                    <span>{file.name}</span>

                    <button
                      type="button"
                      className="remove-file"
                      onClick={() => {
                        setFile(null);

                        if (fileRef.current) {
                          fileRef.current.value = "";
                        }
                      }}
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}

                <button
                  className="primary-button"
                  disabled={busy || !file}
                >
                  {busy ? (
                    <>
                      <LoaderCircle
                        className="spin"
                        size={16}
                      />
                      Extracting, embedding and indexing...
                    </>
                  ) : (
                    <>
                      <UploadCloud size={17} />
                      Upload and analyze
                    </>
                  )}
                </button>

              </form>

            ) : (

              <form onSubmit={submitUrl}>

                <label htmlFor="source-url">
                  {active === "video"
                    ? "Public video URL"
                    : "Public URL"}
                </label>

                <div className="input-row">

                  <input
                    id="source-url"
                    type="url"
                    placeholder={
                      active === "video"
                        ? "https://www.youtube.com/watch?v=..."
                        : "https://example.com/documentation"
                    }
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    required
                  />

                  <button
                    className="primary-button"
                    disabled={busy || !url.trim()}
                  >
                    {busy ? (
                      <>
                        <LoaderCircle
                          className="spin"
                          size={15}
                        />
                        Processing...
                      </>
                    ) : active === "video" ? (
                      "Add video"
                    ) : (
                      "Add link"
                    )}
                  </button>

                </div>

              </form>
            )}

            <div className="notice">
              <ShieldAlert size={18} />

              <span>
                Private, login-protected, password-protected
                or restricted sources are not supported.
                Never provide passwords, cookies or session
                credentials.
              </span>
            </div>

            {message && (
              <div
                className={`result ${
                  error ? "error" : "success"
                }`}
              >
                {error ? (
                  <ShieldAlert size={17} />
                ) : (
                  <CheckCircle2 size={17} />
                )}

                <span>{message}</span>
              </div>
            )}

          </>
        ) : (

          <>
            <div className="panel-title">

              <div>
                <h2>Add a learning resource</h2>

                <p>
                  Choose a source type above to upload a
                  file or submit a public URL.
                </p>
              </div>

              <span className="status">
                Source intake
              </span>

            </div>

            <div className="empty-state">
              <UploadCloud size={27} />

              <strong>
                Your learning workspace starts here
              </strong>

              <span>
                Select Documents, Videos, or Public links
                to add your first source.
              </span>
            </div>

            <div className="notice">
              <ShieldAlert size={18} />

              <span>
                Private, login-protected, password-protected
                or restricted links are not supported.
                We never ask for passwords, cookies or
                session credentials.
              </span>
            </div>
          </>
        )}

      </section>

      {/* KNOWLEDGE BASE */}

      <section className="workspace">

        <div className="workspace-heading">

          <div>
            <div className="eyebrow">
              <BrainCircuit size={15} />
              YOUR KNOWLEDGE BASE
            </div>

            <h2>Indexed learning sources</h2>

            <p>
              Documents, videos and public links become
              searchable after successful extraction
              and embedding.
            </p>
          </div>

          <button
            className="secondary-button"
            onClick={() => {
              void refreshSources();
            }}
            disabled={refreshing}
          >
            {refreshing ? (
              <>
                <LoaderCircle
                  size={15}
                  className="spin"
                />
                Refreshing...
              </>
            ) : (
              <>
                <RefreshCw size={15} />
                Refresh
              </>
            )}
          </button>

        </div>

        {refreshError && (
          <div className="result error">
            <ShieldAlert size={17} />
            <span>
              Could not refresh sources: {refreshError}
            </span>
          </div>
        )}

        {sources.length === 0 ? (

          <div className="empty-state source-empty">

            <FileText size={25} />

            <strong>
              No indexed learning sources yet
            </strong>

            <span>
              Upload a document or add a public link or
              video with accessible content.
            </span>

            <button
              className="secondary-button"
              onClick={() => void refreshSources()}
              disabled={refreshing}
            >
              <RefreshCw size={15} />
              Try again
            </button>

          </div>

        ) : (

          <div className="source-list">

            {sources.map((source) => (

              <article
                className="source-item"
                key={source.id}
              >

                <div className="source-icon">
                  {sourceIcon(source.type)}
                </div>

                <div className="source-info">

                  <strong>{source.name}</strong>

                  <span>
                    {source.type || "document"}
                    {" · "}
                    {source.page_count ?? 0} pages
                    {" · "}
                    {source.chunk_count ?? 0} chunks
                    {" · "}
                    {source.status}
                  </span>

                  {source.url && (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open original source
                    </a>
                  )}

                </div>

                <button
                  className="secondary-button"
                  disabled={
                    analyzingId === source.id ||
                    source.status !== "indexed" &&
                    source.status !== "analyzed"
                  }
                  onClick={() => void analyzeSource(source)}
                >
                  {analyzingId === source.id ? (
                    <>
                      <LoaderCircle
                        className="spin"
                        size={15}
                      />
                      Analyzing
                    </>
                  ) : (
                    <>
                      <Sparkles size={15} />
                      Generate summary
                    </>
                  )}
                </button>

              </article>

            ))}

          </div>
        )}

        {/* PROFESSIONAL SUMMARY */}

        {summary && (

          <article className="summary-card">

            <h3>
              <Sparkles size={17} />
              Professional document summary
            </h3>

            <p className="summary-source">
              Source: {summarySource}
            </p>

            <div className="summary-text markdown-content">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {summary}
              </ReactMarkdown>
            </div>

          </article>

        )}

      </section>


      {/* VISUAL MIND MAP */}

      <section className="workspace mindmap-workspace">
        <div className="workspace-heading">
          <div>
            <div className="eyebrow">
              <BrainCircuit size={15} />
              VISUAL LEARNING
            </div>
            <h2>Generate a visual mind map</h2>
            <p>Turn an indexed source into a connected concept map.</p>
          </div>
        </div>

        <div className="mindmap-toolbar">
          <label htmlFor="mindmap-source">Learning source</label>
          <select
            id="mindmap-source"
            value={selectedSourceId || sources[0]?.id || ""}
            onChange={(event) => setSelectedSourceId(event.target.value)}
            disabled={sources.length === 0 || mindMapBusy}
          >
            {sources.length === 0 ? (
              <option value="">No indexed sources</option>
            ) : (
              sources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.name}
                </option>
              ))
            )}
          </select>

          <label htmlFor="mindmap-mode">Learning mode</label>
          <select
            id="mindmap-mode"
            value={mindMapMode}
            onChange={(event) => setMindMapMode(event.target.value as LearningMode)}
            disabled={mindMapBusy}
          >
            <option value="kid">Kid Mode</option>
            <option value="student">Student Mode</option>
            <option value="technical">Technical Mode</option>
          </select>

          <button
            className="primary-button"
            type="button"
            onClick={() => void generateVisualMindMap()}
            disabled={sources.length === 0 || mindMapBusy}
          >
            {mindMapBusy ? "Generating..." : "Generate Mind Map"}
          </button>
        </div>

        <div className="mindmap-mode-help">
          {mindMapMode === "kid" &&
            "Kid Mode: simple words, familiar analogies and easy examples."}
          {mindMapMode === "student" &&
            "Student Mode: structured concepts, step-by-step explanations and examples."}
          {mindMapMode === "technical" &&
            "Technical Mode: precise terminology, implementation details and deeper relationships."}
        </div>

        {mindMapError && (
          <div className="result error">
            <ShieldAlert size={17} />
            <span>{mindMapError}</span>
          </div>
        )}

        {mindMapBusy && (
          <div className="result">
            <LoaderCircle className="spin" size={17} />
            <span>Generating concepts from your indexed source...</span>
          </div>
        )}

        {mindMap ? (
          <>
            <article className="mindmap-summary">
              <h3>{mindMap.title}</h3>
              <p>{mindMap.introduction}</p>
              <small>
                Source: {mindMap.source_name} · Mode: {mindMap.learning_mode}
              </small>
            </article>

            <div className="mindmap-export-toolbar">
              <button className="secondary-button" onClick={() => void exportMindMapImage("png")}>Export PNG</button>
              <button className="secondary-button" onClick={() => void exportMindMapImage("svg")}>Export SVG</button>
              <button className="secondary-button" onClick={() => void exportMindMapPdf()}>Export PDF</button>
              <button className="secondary-button" onClick={exportMindMapJson}>Export JSON</button>
              <button className="secondary-button" onClick={exportMindMapMarkdown}>Export Markdown</button>
            </div>

            <div className="mindmap-canvas" ref={mindMapRef}>
              <ReactFlow
                nodes={mindMapNodes}
                edges={mindMapEdges}
                nodeTypes={mindMapNodeTypes}
                fitView
                fitViewOptions={{ padding: 0.2 }}
                nodesConnectable={false}
                onNodeClick={(_, node) =>
                  setSelectedMindMapNode(node.data as MindMapNodeData)
                }
              >
                <Background />
                <Controls />
                <MiniMap />
              </ReactFlow>
            </div>

            {selectedMindMapNode && (
              <article className="mindmap-details">
                <h3>{selectedMindMapNode.label}</h3>
                <p>{selectedMindMapNode.description}</p>
                {selectedMindMapNode.citation?.source && (
                  <small>
                    Source: {selectedMindMapNode.citation.source}
                    {selectedMindMapNode.citation.page
                      ? ` · Page ${selectedMindMapNode.citation.page}`
                      : ""}
                  </small>
                )}
              </article>
            )}

            <article className="mindmap-takeaway">
              <h3>Key takeaway</h3>
              <p>{mindMap.keyTakeaway}</p>
            </article>
          </>
        ) : (
          <div className="empty-state">
            <BrainCircuit size={26} />
            <strong>Your visual mind map will appear here</strong>
            <span>Select a source and learning mode, then generate your map.</span>
          </div>
        )}
      </section>

      {/* DOCUMENT CHAT */}

      <section className="panel chat-panel">

        <div className="panel-title">

          <div>
            <h2>
              <MessageCircle size={20} />
              Chat with your documents
            </h2>

            <p>
              Ask questions and receive answers grounded
              in your indexed sources.
            </p>
          </div>

          <span className="status">
            {sources.length} source(s)
          </span>

        </div>

        <div className="chat-messages">

          {chat.length === 0 ? (

            <div className="empty-state">

              <MessageCircle size={25} />

              <strong>
                Your document chat starts here
              </strong>

              <span>
                Try: "What are the main concepts in
                this document?"
              </span>

            </div>

          ) : (

            chat.map((item, index) => (

              <div
                className={`chat-message ${item.role}`}
                key={index}
              >

                <div className="chat-role">
                  {item.role === "user"
                    ? "You"
                    : "IntelliLearn AI"}
                </div>

                <div className="chat-text markdown-content">
                  {item.role === "assistant" ? (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                    >
                      {item.text}
                    </ReactMarkdown>
                  ) : (
                    item.text
                  )}
                </div>

                {item.citations &&
                  item.citations.length > 0 && (

                    <div className="citations">

                      <strong>Sources:</strong>

                      {item.citations.map((citation, j) => (
                        <span key={j}>
                          {citation.source}
                          {citation.page
                            ? ` · page ${citation.page}`
                            : ""}
                          {j < item.citations!.length - 1
                            ? "; "
                            : ""}
                        </span>
                      ))}

                    </div>
                  )}

              </div>

            ))

          )}

          {chatBusy && (
            <div className="chat-message assistant">
              <LoaderCircle
                className="spin"
                size={16}
              />
              Searching your documents...
            </div>
          )}

        </div>

        <form
          className="chat-form"
          onSubmit={sendQuestion}
        >

          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              sources.length
                ? "Ask a question about your indexed sources..."
                : "Upload and index a source before chatting"
            }
            disabled={sources.length === 0 || chatBusy}
          />

          <button
            className="primary-button"
            disabled={
              !question.trim() ||
              sources.length === 0 ||
              chatBusy
            }
          >
            <Send size={16} />
            Send
          </button>

        </form>

      </section>

      <footer>
        IntelliLearn AI · Multi-source learning workspace
        · API: localhost:8000
      </footer>

    </main>
  );
}
