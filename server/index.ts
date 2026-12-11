import "dotenv/config";
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import express, { type ErrorRequestHandler, type Request, type RequestHandler, type Response } from "express";
import multer from "multer";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import next from "next";
import { connect } from "./db";
import { extract } from "./ingest";
import { abstain, answer, embed, embeddingModel, type Evidence } from "./ai";

const dev = process.argv.includes("--dev");
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";
const db = await connect();
const web = next({ dev, webpack: true, hostname: host, port });
await web.prepare();
const app = express();
const api = express.Router();
const scryptAsync = promisify(scrypt);
const day = 24 * 60 * 60 * 1000;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const sessionCookie = {
  httpOnly: true, sameSite: "lax" as const, secure: process.env.COOKIE_SECURE === "true", path: "/",
};
const tokenFrom = (req: Request) => /(?:^|;\s*)vl_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? "")?.[1];
class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

app.use(helmet({ contentSecurityPolicy: false, strictTransportSecurity: sessionCookie.secure }));
api.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      ((req.headers.origin && req.headers.origin !== "http://" + req.headers.host &&
        req.headers.origin !== "https://" + req.headers.host) ||
        req.headers["sec-fetch-site"] === "cross-site")) {
    throw new HttpError(403, "Use the app’s own origin for this request.");
  }
  next();
});
api.use(express.json({ limit: "16kb" }));
api.get("/health", async (_req, res) => {
  await db.query("SELECT 1");
  res.json({ status: "ok" });
});

const authLimit = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: "draft-8",
  legacyHeaders: false, message: { error: "Too many sign-in requests. Try again later." } });
api.use(["/register", "/login"], authLimit);
const credentials = (req: Request) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = req.body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      typeof password !== "string" || password.length < 10 || password.length > 128) {
    throw new HttpError(400, "Enter a valid email and a password of 10 to 128 characters.");
  }
  return { email, password };
};
async function session(res: Response, owner: string, previous?: string) {
  const token = randomBytes(32).toString("hex");
  await db.transaction(async client => {
    await client.query("DELETE FROM sessions WHERE expires <= now() OR token = $1", [previous ? hash(previous) : null]);
    await client.query("INSERT INTO sessions VALUES ($1, $2, now() + interval '1 day')", [hash(token), owner]);
  });
  res.cookie("vl_session", token, { ...sessionCookie, maxAge: day });
}
api.post("/register", async (req, res) => {
  const { email, password } = credentials(req);
  const salt = randomBytes(16).toString("hex");
  const key = await scryptAsync(password, salt, 64) as Buffer;
  const id = randomUUID();
  const result = await db.query("INSERT INTO accounts (id, email, password) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id",
    [id, email, salt + ":" + key.toString("hex")]);
  if (!result.rows.length) throw new HttpError(409, "An account already exists for this email.");
  await session(res, id, tokenFrom(req));
  res.status(201).json({ email });
});
api.post("/login", async (req, res) => {
  const { email, password } = credentials(req);
  const { rows: [account] } = await db.query<{ id: string; password: string }>("SELECT id, password FROM accounts WHERE email = $1", [email]);
  const [salt, expected] = (account?.password ?? "dummy:" + "0".repeat(128)).split(":");
  const actual = await scryptAsync(password, salt, 64) as Buffer;
  if (!timingSafeEqual(actual, Buffer.from(expected, "hex")) || !account) {
    throw new HttpError(401, "Email or password is incorrect.");
  }
  await session(res, account.id, tokenFrom(req));
  res.json({ email });
});
api.post("/logout", async (req, res) => {
  const token = tokenFrom(req);
  if (token) await db.query("DELETE FROM sessions WHERE token = $1", [hash(token)]);
  res.clearCookie("vl_session", sessionCookie).sendStatus(204);
});
const authenticated: RequestHandler = async (req, res, next) => {
  const token = tokenFrom(req);
  if (!token) throw new HttpError(401, "Sign in to continue.");
  const { rows: [account] } = await db.query<{ id: string; email: string }>(
    "SELECT a.id, a.email FROM sessions s JOIN accounts a ON s.owner = a.id WHERE s.token = $1 AND s.expires > now()", [hash(token)]);
  if (!account) throw new HttpError(401, "Your session expired. Sign in again.");
  res.locals.account = account;
  next();
};
api.use(authenticated);
api.get("/session", (_req, res) => res.json({ email: res.locals.account.email }));

const upload = multer({ limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 } }).single("file");
const documentFields = "id, name, version, pages, updated_at";
api.get("/documents", async (_req, res) => {
  const { rows } = await db.query("SELECT " + documentFields + " FROM documents WHERE owner = $1 ORDER BY updated_at DESC", [res.locals.account.id]);
  res.json(rows);
});
function documentId(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) {
    throw new HttpError(404, "Document not found.");
  }
  return value;
}
const saveDocument: RequestHandler = async (req, res) => {
  if (!req.file) throw new HttpError(400, "Choose a PDF or text file.");
  const owner = res.locals.account.id;
  const replacing = req.params.id !== undefined;
  const id = replacing ? documentId(req.params.id) : randomUUID();
  if (replacing && !(await db.query("SELECT id FROM documents WHERE id=$1 AND owner=$2", [id, owner])).rows.length) {
    throw new HttpError(404, "Document not found.");
  }
  const decoded = Buffer.from(req.file.originalname, "latin1").toString("utf8");
  const name = (decoded.includes("\uFFFD") ? req.file.originalname : decoded).slice(0, 255);
  let parsed;
  try {
    parsed = await extract(name, req.file.buffer);
  } catch (error) {
    throw new HttpError(422, error instanceof Error ? error.message : "Could not read the document.");
  }
  const { pages, chunks } = parsed;
  const embeddings = await embed(chunks.map(chunk => chunk.content));
  const document = await db.transaction(async client => {
    await client.query("UPDATE accounts SET revision=revision+1 WHERE id=$1", [owner]);
    const { rows: [row] } = replacing
      ? await client.query("UPDATE documents SET name=$3, pages=$4, version=version+1, updated_at=now() WHERE id=$1 AND owner=$2 RETURNING " + documentFields, [id, owner, name, pages])
      : await client.query("INSERT INTO documents (id, owner, name, pages) VALUES ($1,$2,$3,$4) RETURNING " + documentFields, [id, owner, name, pages]);
    if (!row) throw new HttpError(404, "Document not found.");
    if (replacing) await client.query("DELETE FROM chunks WHERE document=$1", [id]);
    const entries = chunks.map((chunk, ordinal) => ({ ...chunk, ordinal, embedding: JSON.stringify(embeddings[ordinal]) }));
    await client.query("INSERT INTO chunks SELECT $1, ordinal, page, content, $2, embedding::vector FROM jsonb_to_recordset($3::jsonb) AS x(ordinal integer, page integer, content text, embedding text)",
      [id, embeddingModel, JSON.stringify(entries)]);
    return row;
  });
  res.status(replacing ? 200 : 201).json(document);
};
const usageLimit = rateLimit({ windowMs: 60_000, limit: 30, keyGenerator: (_req, res) => res?.locals?.account?.id ?? "",
  legacyHeaders: false, standardHeaders: "draft-8", message: { error: "Rate limit reached. Try again in a minute." } });
api.post("/documents", usageLimit, upload, saveDocument);
api.put("/documents/:id", usageLimit, upload, saveDocument);
api.delete("/documents/:id", async (req, res) => {
  const id = documentId(req.params.id);
  const owner = res.locals.account.id;
  await db.transaction(async client => {
    await client.query("UPDATE accounts SET revision=revision+1 WHERE id=$1", [owner]);
    const result = await client.query("DELETE FROM documents WHERE id=$1 AND owner=$2 RETURNING id", [id, owner]);
    if (!result.rows.length) throw new HttpError(404, "Document not found.");
  });
  res.sendStatus(204);
});
api.post("/chat", usageLimit, async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question || question.length > 1000) throw new HttpError(400, "Enter a question of up to 1,000 characters.");
  if (/^(?:hi|hello|hey|hiya|howdy|greetings|good (?:morning|afternoon|evening))(?:\s+there)?[!.,?\s👋]*$/iu.test(question)) {
    res.json({ answer: "Hi! Ask me a question about an uploaded document, or upload a PDF or text file to get started.", sources: [] });
    return;
  }
  const owner = res.locals.account.id;
  const { rows: [account] } = await db.query<{ revision: number }>("SELECT revision FROM accounts WHERE id=$1", [owner]);
  const { rows: indexed } = await db.query("SELECT 1 FROM documents d JOIN chunks c ON d.id=c.document WHERE d.owner=$1 AND c.model=$2 LIMIT 1", [owner, embeddingModel]);
  if (!indexed.length) { res.json(abstain); return; }
  const [embedding] = await embed([question]);
  const { rows: evidence } = await db.query<Evidence>(
    "SELECT c.document, d.name, d.version, c.page, c.content FROM chunks c JOIN documents d ON d.id=c.document " +
    "WHERE d.owner=$1 AND c.model=$2 AND (CASE WHEN vector_dims(c.embedding)=vector_dims($3::vector) THEN c.embedding <=> $3::vector END) < $4 " +
    "ORDER BY CASE WHEN vector_dims(c.embedding)=vector_dims($3::vector) THEN c.embedding <=> $3::vector END, c.document, c.ordinal LIMIT 6",
    [owner, embeddingModel, JSON.stringify(embedding), process.env.AI_MODE === "openai" ? 0.85 : 1]);
  const result = await answer(question, evidence);
  const { rows } = await db.query("SELECT 1 FROM accounts WHERE id=$1 AND revision=$2", [owner, account.revision]);
  if (!rows.length) throw new HttpError(409, "Your documents changed during this answer. Ask again.");
  res.json(result);
});
api.use((_req, _res) => { throw new HttpError(404, "Endpoint not found."); });
const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
  if (error instanceof multer.MulterError) {
    res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: "Upload one PDF or TXT file up to 10 MB." }); return;
  }
  if (error.status === 400 || error.status === 413) { res.status(error.status).json({ error: "Invalid request body." }); return; }
  console.error(error instanceof Error ? error.message : "Request failed");
  res.status(500).json({ error: "The request failed. Try again or check the server configuration." });
};
api.use(onError);
app.use("/api", api);
const handlePage = web.getRequestHandler();
app.use((req, res) => handlePage(req, res));
app.listen(port, host, () => console.log("ViralLens is running on http://" + host + ":" + port));
