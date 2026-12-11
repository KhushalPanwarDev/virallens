"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowRight, ArrowUp, BookOpen, FileText, Layers3, LogOut, MessageSquare, Plus, RefreshCw, Trash2, X } from "lucide-react";

type Document = { id: string; name: string; version: number; pages: number };
type Source = { document: string; name: string; page: number; version: number; content: string };
type Reply = { answer: string; sources: Source[] };
type Turn = Reply & { question: string };
class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const result = await fetch("/api" + path, init);
  if (result.status === 204) return undefined as T;
  const data = await result.json();
  if (!result.ok) throw new ApiError(data.error ?? "The request failed.", result.status);
  return data;
}
function json(body: object): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export default function Home() {
  const [email, setEmail] = useState("");
  const [ready, setReady] = useState(false);
  const [register, setRegister] = useState(true);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [fileTarget, setFileTarget] = useState<Document>();
  const [deleteTarget, setDeleteTarget] = useState<Document>();
  const [source, setSource] = useState<Source>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const active = useRef(false);

  async function loadLibrary() {
    setDocuments(await api<Document[]>("/documents"));
  }

  useEffect(() => {
    api<{ email: string }>("/session").then(async session => {
      setEmail(session.email);
      await loadLibrary();
    }).catch(error => {
      if (!(error instanceof ApiError && error.status === 401)) setError("Could not load your workspace.");
    }).finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (turns.length) chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns]);

  async function run(label: string, work: () => Promise<void>) {
    if (active.current) return;
    active.current = true;
    setBusy(label);
    setError("");
    try { await work(); }
    catch (error) {
      if (email && error instanceof ApiError && error.status === 401) reset();
      setError(error instanceof Error ? error.message : "The request failed.");
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  function reset() {
    setEmail(""); setTurns([]); setDocuments([]); setQuestion(""); setSource(undefined); setDeleteTarget(undefined);
  }
  function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run("Signing in…", async () => {
      const session = await api<{ email: string }>(register ? "/register" : "/login",
        json({ email: fields.get("email"), password: fields.get("password") }));
      setEmail(session.email);
      await loadLibrary();
    });
  }
  function pickFile(document?: Document) {
    setFileTarget(document);
    fileInput.current?.click();
  }
  function saveFile(file?: File) {
    if (!file) return;
    const body = new FormData();
    body.append("file", file);
    void run(fileTarget ? "Replacing document…" : "Indexing document…", async () => {
      await api(fileTarget ? "/documents/" + fileTarget.id : "/documents", { method: fileTarget ? "PUT" : "POST", body });
      if (fileTarget) {
        setTurns([]); setSource(undefined);
      }
      await loadLibrary();
    });
  }
  function deleteDocument() {
    if (!deleteTarget) return;
    void run("Deleting document…", async () => {
      await api("/documents/" + deleteTarget.id, { method: "DELETE" });
      setDeleteTarget(undefined); setSource(undefined); setTurns([]);
      await loadLibrary();
    });
  }
  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = question.trim();
    if (!query) return;
    void run("Finding evidence…", async () => {
      const reply = await api<Reply>("/chat", json({ question: query }));
      setTurns(previous => [...previous, { question: query, ...reply }]);
      setQuestion("");
    });
  }

  const brand = <span className="brand"><span className="brand-icon"><Layers3 size={21} /></span> ViralLens</span>;
  if (!ready) return <main className="loading">{brand}<p>Loading workspace…</p></main>;
  if (!email) return <main className="auth-shell">
    <section className="auth-story">
      {brand}
      <div className="auth-intro">
        <div className="stack-art" aria-hidden="true"><div /><div /><div><FileText size={50} strokeWidth={1.4} /></div></div>
        <h1>Answers from<br />your documents.</h1>
        <p>Ask a question and see the passages that support the answer.</p>
      </div>
      <div className="auth-footer"><BookOpen size={16} /> Your private document workspace</div>
    </section>
    <section className="auth-panel">
      <form className="auth-form" onSubmit={authenticate}>
        <h2>{register ? "Create your account" : "Welcome back"}</h2>
        <p>{register ? "Get started with your own document library." : "Sign in to open your document library."}</p>
        <label>Email address<input name="email" type="email" autoComplete="email" required placeholder="you@example.com" /></label>
        <label>Password<input name="password" type="password" autoComplete={register ? "new-password" : "current-password"} required minLength={10} maxLength={128} placeholder="At least 10 characters" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary auth-submit" disabled={!!busy}>{busy || (register ? "Create account" : "Sign in")} <ArrowRight size={17} /></button>
        <div className="auth-switch">{register ? "Already have an account?" : "New to ViralLens?"}{" "}
          <button type="button" onClick={() => { setRegister(!register); setError(""); }} disabled={!!busy}>{register ? "Sign in" : "Create account"}</button></div>
      </form>
    </section>
  </main>;

  return <main className="workspace">
    <aside className="library" aria-label="Document library">
      {brand}
      <div className="library-content">
        <div className="library-title"><h2>Documents</h2><span>{documents.length}</span></div>
        <button className="primary upload" disabled={!!busy} onClick={() => pickFile()}><Plus size={18} /> Upload document</button>
        <input ref={fileInput} type="file" accept=".pdf,.txt" aria-label="Choose document" hidden onChange={event => {
          saveFile(event.target.files?.[0]); event.target.value = "";
        }} />
        {!documents.length && <div className="library-empty">PDF or TXT · Up to 10 MB</div>}
        <div className="documents">{documents.map(document => <div className="document" key={document.id}>
          <FileText size={18} className="doc-icon" />
          <div className="doc-info"><strong title={document.name}>{document.name}</strong><span>v{document.version} · {document.pages} {document.pages === 1 ? "page" : "pages"}</span></div>
          <button className="icon-button" title="Replace document" aria-label={"Replace " + document.name} disabled={!!busy} onClick={() => pickFile(document)}><RefreshCw size={15} /></button>
          <button className="icon-button" title="Delete document" aria-label={"Delete " + document.name} disabled={!!busy} onClick={() => setDeleteTarget(document)}><Trash2 size={15} /></button>
        </div>)}</div>
      </div>
      <div className="account"><span className="avatar">{email[0]?.toUpperCase()}</span><span className="account-email" title={email}>{email}</span>
        <button className="icon-button" aria-label="Sign out" title="Sign out" disabled={!!busy} onClick={() => void run("Signing out…", async () => {
          await api("/logout", { method: "POST" }); reset();
        })}><LogOut size={17} /></button></div>
    </aside>
    <section className="conversation" aria-label="Document chat">
      <header className="chat-header"><h2><MessageSquare size={18} /> Document chat</h2>
        {!!turns.length && <button className="secondary" disabled={!!busy} onClick={() => { setTurns([]); setSource(undefined); }}>Clear chat</button>}
      </header>
      <div className="chat-body">
        {!turns.length ? <div className="welcome">
          <div className="welcome-icon"><BookOpen size={30} strokeWidth={1.6} /></div>
          <h1>Ask your documents</h1>
          <p>{documents.length ? "Ask a question below. Open a source to see the supporting passage." : "Upload a PDF or text file to start asking questions and exploring sources."}</p>
          {!documents.length && <button className="secondary" disabled={!!busy} onClick={() => pickFile()}><ArrowDown size={16} /> Choose a document</button>}
        </div> : <div className="turns">{turns.map((turn, index) => <article className="turn" key={index}>
          <div className="question">{turn.question}</div>
          <div className="reply"><span className="reply-mark"><Layers3 size={17} /></span><div>
            <p>{turn.answer}</p>
            {turn.sources.length > 0 && <div className="sources">{turn.sources.map((entry, i) =>
              <button className="source-pill" key={i} onClick={() => setSource(entry)}>
                <FileText size={14} /> [{i + 1}] {entry.name} · p. {entry.page}
              </button>)}</div>}
          </div></div>
        </article>)}<div ref={chatEnd} /></div>}
      </div>
      <footer className="composer">
        {error && <p role="alert" className="error">{error}</p>}
        {busy && <p role="status" className="operation">{busy}</p>}
        <form onSubmit={ask}>
          <input aria-label="Ask a question" maxLength={1000} value={question} onChange={event => setQuestion(event.target.value)} placeholder="Ask a question about your documents…" disabled={!!busy} />
          <button className="primary send" aria-label="Send question" disabled={!!busy || !question.trim()}><ArrowUp size={21} /></button>
        </form>
      </footer>
    </section>
    {source && <div className="overlay" onClick={() => setSource(undefined)}>
      <section role="dialog" aria-modal="true" aria-label="Source passage" className="modal" onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === "Escape") setSource(undefined); }}>
        <header><h2>Source passage</h2><button autoFocus className="icon-button" aria-label="Close source" onClick={() => setSource(undefined)}><X size={20} /></button></header>
        <p className="source-title">{source.name} · Page {source.page} · Version {source.version}</p>
        <blockquote>{source.content}</blockquote>
      </section>
    </div>}
    {deleteTarget && <div className="overlay">
      <section role="alertdialog" aria-modal="true" aria-label="Delete document" className="modal"
        onKeyDown={event => { if (event.key === "Escape" && !busy) setDeleteTarget(undefined); }}>
        <header><h2>Delete document?</h2></header>
        <p>Remove <strong>{deleteTarget.name}</strong> and its indexed passages from your library.</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="modal-actions"><button autoFocus className="secondary" disabled={!!busy} onClick={() => setDeleteTarget(undefined)}>Cancel</button>
          <button className="danger" disabled={!!busy} onClick={deleteDocument}>{busy || "Delete document"}</button></div>
      </section>
    </div>}
  </main>;
}
