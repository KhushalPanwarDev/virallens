# ViralLens

ViralLens is a private workspace for asking independent questions about uploaded PDF and text documents. Answers cite the indexed passages used as evidence. Open a citation to see its filename, page, version, and excerpt.

## Run locally

Use Node.js 22.13+ or 24 LTS. To run with an embedded PostgreSQL database and no AI key:

```sh
npm ci
npm run dev
```

Open [ViralLens on localhost](http://127.0.0.1:3000), create an account, and upload a document. Local mode uses hashed lexical embeddings and returns a line that contains all significant question terms. Use wording from the document for offline review and reproducible testing. Use OpenAI mode for semantic retrieval and generated answers.

With Docker and Compose installed, the following command starts the application and a standalone PostgreSQL 17 instance with pgvector:

```sh
docker compose up --build
```

For a native production build, run `npm run build` followed by `npm start`. Express serves both the API and the Next.js app from the same port.

## Configure OpenAI

Copy `.env.example` to `.env`, uncomment `AI_MODE=openai`, and set `OPENAI_API_KEY`. Restart the app with `npm run dev` or `docker compose up --build`. The key stays on the server. Only enable this mode for files you are allowed to send to the configured provider.

| Variable | Default or purpose |
| --- | --- |
| `AI_MODE` | `local` for extractive answers, `openai` for generated answers |
| `OPENAI_API_KEY` | Required in OpenAI mode |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1`; compatible endpoints must support embeddings and JSON-mode chat completions |
| `OPENAI_EMBED_MODEL` | `text-embedding-3-small` |
| `OPENAI_CHAT_MODEL` | `gpt-4.1-mini` |
| `DATABASE_URL` | Optional standalone PostgreSQL connection with pgvector available. The app falls back to an embedded database |
| `DATA_DIR` | Embedded database directory, defaults to `.data` |
| `HOST`, `PORT` | `127.0.0.1`, `3000` for native runs |
| `COOKIE_SECURE` | Set to `true` when serving over HTTPS |

Upload or replace documents after switching embedding models or providers. Each chunk is tagged with the embedding model that created it, and retrieval filters by model and dimension.

## How it works

```text
Browser → Next.js workspace → Express API → PostgreSQL and pgvector
                                    ├─ Extract and embed on upload
                                    └─ Retrieve owned evidence and answer
```

- **Ingestion** accepts one selectable-text PDF or UTF-8 TXT file up to 10 MB. PDF rows are reconstructed from text coordinates, with wider horizontal gaps rendered as column boundaries. Chunks retain page numbers for citation and prefer to break at row boundaries. The app supports up to 250 PDF pages, 600,000 extracted PDF characters, and 1,000 chunks per document.
- **Retrieval** restricts the query to documents owned by the authenticated account, then ranks by cosine distance. OpenAI mode sends up to six excerpts to the model. The API checks that cited identifiers refer to supplied excerpts and abstains when there is no usable evidence or citation.
- **Document versions** swap old chunks for new ones in one database transaction. A failed extraction or embedding preserves the previous version. Deleting a document cascades to its chunks. A revision check rejects an answer if the library changes while it is being generated.
- **Privacy** uses scrypt password hashes, random sessions stored as hashes, HTTP-only cookies, same-origin write checks, and rate limits. Original upload binaries remain in memory during indexing. Chat turns and citation excerpts shown in the conversation live in the current browser tab and clear when a document is replaced or deleted through that tab.
- **Prompt handling** passes excerpts as structured untrusted data to a model with no tool access. The application renders strings as text, independently retrieves evidence per account, and validates citation references. Citation validation checks provenance. It cannot establish that the model interpreted a passage correctly.

## Verification

```sh
npm ci
npx playwright install chromium
npm run check
npm test
```

The browser suite can also use an installed Microsoft Edge on Windows. The tests run through the production Next.js and Express server with an isolated in-memory PostgreSQL and pgvector database. The flows cover registration, sign-in, PDF table extraction, citations from the last page of an 80-page PDF, version replacement, failed replacement, deletion, insufficient evidence, cross-account isolation, and cross-origin write rejection.

The provider contract tests stub OpenAI-compatible responses and verify embedding order, handling of untrusted evidence, and rejection of invalid citations.

For a live-provider smoke test, configure OpenAI mode, upload [the sample policy](demo/renewal-v1.txt), and ask “What is the North America renewal period?” Check the amount against the cited passage. Follow the [demo script](DEMO.md) to exercise replacement, isolation, and deletion.

## Scope

The PDF parser handles selectable text and simple column layouts. Scanned PDFs require OCR before upload, and complex reading orders or merged cells may need manual review. Uploads index synchronously. The app uses exact vector search within each account and is designed for a small document library. Account recovery and email verification are outside this take-home scope. Use TLS, secure cookies, external PostgreSQL, and a suitably configured reverse proxy for a hosted deployment.

## AI assistance

OpenAI Codex drafted the implementation, review documentation, and browser tests. The app uses an OpenAI-compatible endpoint only when configured in OpenAI mode. Test fixtures and demo documents are synthetic. See the [GitHub submission guide](SUBMISSION.md) and [recording script](DEMO.md).
