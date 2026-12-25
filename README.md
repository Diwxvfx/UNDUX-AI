<p align="center">
  <img src="https://raw.githubusercontent.com/Diwxvfx/UNDUX-AI/377a7bfc4b216aa2dc56b3c98bfe1c4d76ee326f/Assets%20UNDUX%20AI/UNDUX%20AI_%20One%20Prompt%2C%20One%20Output.png" alt="UNDUX AI — One Prompt, One Output" width="100%">
</p>

# UNDUX AI

Ask once. Every working model has its turn.

UNDUX AI is a web app for passing one prompt through every working AI model your provider keys can use, in order, and streaming back the final improved answer. Each account can save any number of OpenAI-compatible provider keys on `/setup`. The backend discovers each key's catalog, strictly probes every candidate (a reply must contain visible text), keeps only the models that actually answer, and saves the working set. A run is a sequential relay: the first selected model drafts an answer, every next selected model receives the original question plus the current draft, checks it and makes the needed simple changes, and returns a complete improved draft. The last successful draft streams back as one answer. A model that errors, times out, refuses or returns no visible text is marked on its port, the previous draft is kept, and the relay moves on to the next model.

Accounts are required: visitors sign in or sign up with email and password on `/login` before they can open the app. After sign-in or sign-up they land on `/setup`, where each account can add any number of OpenAI-compatible provider keys, test each one, pick working models from each key, and save them encrypted on the server. `Skip` opens the console on the shared server or demo provider. Profiles, saved runs, uploads and per-user provider keys live on the server, scoped to each Firebase account. The owner has a separate, unlinked dashboard at `#admin`.

The panel is not a fixed list. In demo mode it shows twelve simulated ports so the whole workflow runs without a key. In live mode the count is whatever your saved keys and their selected models can field.

## What you get

- **Provider keys stay on the server.** Each account saves its own keys on `/setup`; each key is encrypted with Fernet (`SETUP_ENCRYPTION_KEY`, or an auto-generated `DATA_DIR/setup.key`) before it reaches SQLite and is never returned to the browser, not even to its owner. `API_KEY` and `API_BASE_URL` in `backend/.env` remain the shared fallback provider; with no saved setup and no key the backend runs in demo mode.
- **Multi-key setup page.** `/setup` lets a signed-in account add any number of provider keys as compact, scrollable cards. Each key keeps its own address, tested working models and ticked selection. Press `TEST` on a key to probe its models without saving; `Add key` adds another key; `Save & open console` encrypts and saves every key together. Models are namespaced as `{key_id}::{model_id}` internally so one relay run can mix models from all saved keys. Re-ticking models later never resends the key, and a new address or key must pass `TEST` before it can be saved. Legacy single-provider setup views and saves remain supported.
- **Live discovery and probing.** The backend reads `GET {base_url}/models` per key, filters for text chat models, probes each one concurrently, and reports both working and failed models. A probe only passes when the model returns visible text (not reasoning-only or blank output). Nothing is hardcoded.
- **A patch panel and a console.** The overview explains the path from keys to answer. `/console` lets you tick ports, filter them, pick a mode, attach PDFs and media, write a prompt, watch every model take its turn on the relay, stop a run, read the streamed answer, copy it, and reopen saved runs. For a saved setup account the console starts from the saved model selection across all keys; the header includes a `setup` link to reopen `/setup`.
- **Three run modes, all sequential relays.** Basic, Medium and Extreme each pass the prompt through every selected model in console order. Basic gives each model a quick, concise pass. Medium asks for fuller reasoning and detail. Extreme asks every model for a deep verification pass over reasoning, edge cases and trade-offs, and can take a couple of minutes.
- **A sequential relay with honest recovery.** Each model in order receives the original question (with any attached PDF text and media) plus the previous model's draft, then returns a complete improved draft that becomes the new current draft. If a model errors, times out, refuses, returns no visible text or is resting after repeated failures, its port reports the reason and the previous draft moves on to the next model. If it fails after streaming part of a draft, the partial text is replaced by the previous draft (`restart` with `text`). The last successful draft is the final answer; if no model succeeds, the run ends with an honest error.
- **PDF and media attachments.** Attach up to four PNG, JPEG or WebP images, MP4 or WebM video, MP3, WAV, OGG or M4A audio files, or PDF documents (12 MB each) to a prompt. PDF text is extracted on the server with `pypdf` and given to every relay step as reference material; PDF bytes never go to providers. Images, video and audio are sent to the relay models as multimodal content. Files are stored under `DATA_DIR/uploads/{uid}/` and can only be read by their owner.
- **Email and password accounts.** Firebase Authentication handles sign-up and sign-in. Passwords are hashed by Firebase and are never stored by UNDUX AI or shown to any admin. The backend verifies each Firebase ID token before serving account data.
- **Server-side profiles, history and setups.** Finished runs, profiles, upload metadata and per-user provider keys are saved to a SQLite store under `backend/data/` (or `DATA_DIR`), scoped by Firebase uid. There is no guest history and nothing is stored in `localStorage`.
- **Hidden owner desk.** Opening `#admin` shows an email-then-password gate. Only the account matching `ADMIN_EMAIL` or `ADMIN_UID` gets data from `/api/admin/*`; every other signed-in account receives `403`. The overview and chat drawer show the final model of each run.
- **Demo mode.** With no `API_KEY` and no saved setup the app runs locally against twelve simulated ports that relay and improve the draft in order. Every demo answer says it is simulated. Demo runs are not throttled.

## Interface walkthrough

The product is organized around three main user-facing stages. The landing page introduces the workflow and shows the live patch panel. The setup page lets an account connect one or more OpenAI-compatible providers, test the available model catalogues, and choose which working models to use. The console brings those selected models into one ordered relay, with controls for run mode, attachments, prompt submission, live port status, streamed output, and saved history.

The showcase below is the single interface collage for the project. It brings the main interface areas together in one view.

<p align="center">
  <img src="https://raw.githubusercontent.com/Diwxvfx/UNDUX-AI/377a7bfc4b216aa2dc56b3c98bfe1c4d76ee326f/Assets%20UNDUX%20AI/UNDUX%20AI%20Interface%20Showcase.png" alt="UNDUX AI interface showcase collage" width="100%">
</p>

In the console, the patch panel represents the models available to the current runtime. Demo mode displays twelve simulated ports; live mode displays the working models discovered from the account's saved provider keys or the shared provider configuration. Each selected model takes its turn in order. Port states make successful, failed, timed-out, or skipped steps visible while the most recent successful draft is retained.

## Architecture

UNDUX AI is divided into a browser frontend, an authenticated FastAPI backend, provider adapters, and a server-side persistence layer. The frontend handles the user experience and sends authenticated requests to the backend. The backend resolves the correct provider runtime for the signed-in account, discovers and checks available models, runs the sequential relay, and streams progress and answer text back to the console.

### System flow

```mermaid
flowchart TD
    A[User in browser] --> B[Firebase Authentication]
    B --> C[Frontend: Login, Setup, Landing, Console]
    C -->|API request + Firebase ID token| D[FastAPI API routes]
    D --> E[Token verification and account context]
    E --> F[Runtime resolution]
    F --> G[Account-specific provider keys]
    F --> H[Shared provider configuration]
    F --> I[Demo provider fallback]
    G --> J[Provider adapters]
    H --> J
    I --> J
    J --> K[Model discovery and strict probes]
    K --> L[Selected models in console order]
    L --> M[Sequential relay]
    M -->|SSE progress, port states, answer deltas| C
    M --> N[SQLite run history]
    D --> O[Owner-scoped upload storage]
    O --> M
    E --> P[Account-scoped profiles and setup data]
    P --> Q[SQLite database; encrypted provider credentials]
```

### Frontend layer

The frontend is a Vite application. Its main page components are grouped under `frontend/src/pages/`: `Login`, `Setup`, `Landing`, `Console`, and `Admin`. Reusable interface elements live in `frontend/src/components/`, including the masthead, hero panel, run view, model picker, model table, liquid-wave artwork, footer, and account bar. Shared application behavior lives in `frontend/src/lib/`, which contains API communication, Server-Sent Events handling, Markdown rendering, routing, Firebase/cloud integration, hooks, validation, and setup helpers. Visual tokens and page-specific styling are kept in `frontend/src/styles/`.

The normal user journey is `/login` → `/setup` → `/console`. The landing page explains the product, while the console is where users select model ports, set a run mode, attach reference files, submit a prompt, and follow the relay. The owner dashboard is separate and is not linked from the normal interface.

### Backend and provider layer

The Python backend is organized under `backend/app/`:

- `api/` exposes the HTTP routes for health checks, model discovery, asking, account data, uploads, provider setup, and owner-only administration.
- `adapters/` provides the provider interface, the OpenAI-compatible implementation, and the local demo implementation.
- `core/` contains the runtime and orchestration logic: provider selection, catalogue discovery, run modes, relay execution, document extraction, circuit breaking, quota handling, authentication, database storage, provider setup, credential encryption, and SSE streaming.
- `data/demo_models.json` supplies the simulated demo-port catalogue.

At startup, `build_provider()` selects the shared environment-configured provider or the demo provider. For a signed-in account with saved provider keys, `RuntimeManager` can build an account-specific runtime using that account's decrypted keys and selected working models. This keeps one user's provider configuration separate from another user's configuration.

### Model discovery and sequential relay

When a provider key is tested or its catalogue is refreshed, the backend requests the provider's model list, filters for text-chat candidates, and probes candidates concurrently. A candidate is considered working only when it returns visible text; blank, reasoning-only, or failed responses do not count as successful probes. The console uses the working models selected by the user, in the order shown in the interface.

A run begins with the original prompt and any supported attachments. The first selected model creates a draft. Every following model receives the original prompt plus the latest complete draft, then returns a revised complete draft. The relay streams progress and text through Server-Sent Events. If a model fails, times out, refuses, or produces no visible text, its port reports the outcome and the previous successful draft is passed forward. If a streaming step fails after partial output, the backend restores the previous draft before continuing. The last successful draft becomes the final answer.

### Authentication, credentials, and storage

Firebase Authentication handles email/password sign-up and sign-in. The frontend sends a Firebase ID token with protected API requests, and the backend verifies that token before serving account data. Provider API keys entered on `/setup` are encrypted on the server with Fernet through `CredentialVault`; the plaintext key is not returned to the browser. Profiles, saved runs, upload metadata, and per-account provider setup records are stored in SQLite under the configured `DATA_DIR`. Uploaded files are stored in owner-scoped directories, and API access checks keep account data separated.

The owner dashboard uses a separate authorization check based on `ADMIN_EMAIL` or `ADMIN_UID`. Normal signed-in accounts do not gain access to the owner endpoints. The architecture therefore separates ordinary user authentication from owner-only administration.

## Quickstart

Requirements: Python 3.12+, Node.js 22+, and npm. Docker is optional.

### 1. Backend

From the repository root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env    # add API_KEY, Firebase and admin values
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

On macOS or Linux use `python3 -m venv .venv`, `source .venv/bin/activate`, `pip install -r requirements.txt`, and `uvicorn app.main:app --reload --port 8000`.

Start the backend from the `backend/` directory so pydantic-settings loads `backend/.env`. With no `API_KEY` the backend starts in demo mode. To go live, set the provider in `backend/.env` and restart the backend:

```ini
API_KEY=your-api-key
API_BASE_URL=https://your-api-endpoint/v1
```

`API_BASE_URL` can be any OpenAI-compatible endpoint that exposes `GET /models` and `POST /chat/completions` with streaming responses. An optional `OPENROUTER_API_KEY` adds free models not already on the primary key.

### 2. Frontend

Open a second terminal from the repository root:

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local   # add the Firebase web config
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to `http://127.0.0.1:8000`. Use `localhost`, not `127.0.0.1`, unless both are listed under Firebase Authentication → Settings → Authorized domains. The first page load redirects to `/login`; after signing in or signing up you land on `/setup`. Choose `Skip` to open `/console` with the shared provider, or add one or more provider keys, press `TEST`, tick models and choose `Save & open console`. Existing `/` and `/console` addresses still work, and signed-in accounts can reopen `/setup` from the console header.

In live mode nothing is sent until you press **TEST** on `/setup`, **Run sample** on the overview or run from the console, so opening the page does not spend quota.

### 3. Verify

```powershell
# Backend tests (from backend/)
.\.venv\Scripts\python.exe -m pytest

# Frontend unit tests and production build (from frontend/)
npm test
npm run build

# Disallowed-word scan (from the repository root)
node scripts/check-banned-words.mjs
```

With both dev servers running, the browser checks are available from `frontend/`. They create and delete their own throwaway Firebase account, so no credentials are needed (set `UNDUX_TEST_EMAIL` and `UNDUX_TEST_PASSWORD` to reuse an existing normal account instead):

```powershell
node scripts/audit-a11y.mjs          # axe-core WCAG 2.2 A/AA + best practices on the real pages
node scripts/check-interactions.mjs  # auth guard, modes, PDF/media uploads, history, reflow, mocked API states
node scripts/capture.mjs             # rewrites frontend/public/screenshots/ and docs/screenshots/admin-desk.png from the running app

# Live end-to-end smoke: creates and deletes throwaway accounts
node scripts/smoke-live.mjs
```

`audit-a11y.mjs`, `check-interactions.mjs` and `capture.mjs` mock the model, ask, upload, thread and setup endpoints (and the admin endpoints for the owner dashboard), so they spend no live quota. The mocked ask stream speaks the relay SSE protocol (`stage`, `port`, `restart`, `delta`, `done`). `smoke-live.mjs` signs up throwaway Firebase accounts, checks health, catalog, profile, uploads, a live Basic-mode relay run, server-side history, admin denial for a normal account, sign-out and sign-in landing on `/setup`, then deletes the accounts. It spends two live model calls.

## Accounts and admin

- **Sign up:** first name, last name, email, password, retype password. Passwords must be 8–12 characters with uppercase and lowercase letters, a number, and only `@` as an optional symbol. Underscores and other symbols are rejected. The rule applies to sign-up only; existing accounts sign in with whatever password they already have.
- **Sign in:** email and password. After either flow the user lands on `/setup`, never on admin. `Skip` opens `/console`.
- **Server-side data:** `GET /api/setup`, `POST /api/setup/test`, `PUT /api/setup`, `PUT /api/setup/selection`, `GET/PUT /api/me/profile`, `GET/PUT/DELETE /api/threads`, `POST/GET /api/uploads` and `POST /api/ask` all require a valid Firebase ID token. Profiles never contain a password field.
- **Saved provider credentials:** stored per key in the `provider_keys` table with the API key encrypted by `CredentialVault` (`backend/app/core/vault.py`). A key is decrypted only on the server to test it or build that account's runtime and is never returned by any endpoint. Admin data shows only provider labels, counts and the first few selected model IDs. Legacy `user_setups` rows are migrated into `provider_keys` once at startup.
- **Admin desk:** open `/#admin` directly. The gate asks for the owner email first, then the password. The backend allows `/api/admin/overview` and `/api/admin/chats/{id}` only when the verified token matches `ADMIN_EMAIL` or `ADMIN_UID`. The overview includes a `Saved setups` count and a non-secret setup column per user. Admin routes are excluded from the OpenAPI schema and no page links to `#admin`.
- **Owner account:** `ADMIN_EMAIL=diwxbhargava@gmail.com` (Firebase uid `Wk7MfCohk8VPb4yPoODW19J1yy2`). Its existing password predates the sign-up rule; consider strengthening it in the Firebase console.

## Provider modes

| Condition | Mode | Catalog behavior |
| --- | --- | --- |
| Account has saved provider keys | `setup` runtime | Each saved key lists and probes its own catalog; models from every key are served together as `{key_id}::{model_id}`. |
| No saved setup and `API_KEY` set | `api` | Lists `GET {API_BASE_URL}/models` and probes every text chat candidate. |
| No saved setup and `API_KEY` empty | `demo` | Twelve local simulated ports. No network calls, no quota. |

The provider label shown in the UI is the host of the provider's base URL (or `Demo mode`).

## Run modes

| Mode | Per-model tokens / timeout | Total relay budget | Draft passed on | Prompt depth |
| --- | --- | --- | --- | --- |
| `basic` | 1,800 / 35 s | 150 s | 12,000 chars | Quick, concise pass; each later model fixes what is needed. |
| `medium` (default) | 2,600 / 50 s | 300 s | 16,000 chars | Fuller reasoning and detail; each later model corrects and adds what is missing. |
| `extreme` | 4,096 / 70 s | 600 s | 24,000 chars | Deep verification of reasoning, edge cases, trade-offs and gaps at every step. |

Every mode runs the selected models one after another in console order. The first model drafts an answer from your question (plus extracted PDF text and any image/video/audio attachments). Each next model receives the original question and the current draft (clipped to the mode's draft limit with a truncation note when longer), checks it, makes the needed simple changes and returns a complete improved answer. The last successful draft is the final answer.

The first-token cutoff is disabled (`model_first_token_timeout_s = 0.0`, and the legacy `EDITOR_FIRST_TOKEN_TIMEOUT_S=0.0` stays at zero) because reasoning models can think for a long time before emitting visible text. Each step is bounded by the per-model timeout and the remaining total relay budget instead. A step that times out, errors, refuses, returns no visible text or is skipped by the circuit breaker reports on its port and the relay continues with the previous draft. After a model finishes streaming part of a draft and then fails, the partial text is replaced by the previous draft.

Every mode instructs models to return clean Markdown, use bullets for lists and steps, and use emoji only when the user asks or one genuinely clarifies a point.

## Configuration

Copy `backend/.env.example` to `backend/.env`. Values are read by the Python backend only.

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_KEY` | empty | Shared provider key. Empty (with no setup keys) runs demo mode. |
| `API_BASE_URL` | empty | OpenAI-compatible base URL for the shared provider. |
| `OPENROUTER_API_KEY`, `OPENROUTER_BASE_URL` | empty, `https://openrouter.ai/api/v1` | Optional secondary provider that adds only free models not already on the primary key. |
| `FIREBASE_PROJECT_ID` | empty | Firebase project ID. |
| `FIREBASE_WEB_API_KEY` | empty | Firebase Web API key used to verify ID tokens via `accounts:lookup`. Required when `REQUIRE_AUTH=true`. |
| `ADMIN_EMAIL`, `ADMIN_UID` | empty | Owner identity allowed to call `/api/admin/*`. |
| `REQUIRE_AUTH` | `true` | Require a signed-in Firebase user for account, upload, thread, setup and ask routes. |
| `DATA_DIR` | `backend/data` | Directory for the SQLite database, uploaded files, the persisted `catalog_snapshot.json` and the generated `setup.key` when `SETUP_ENCRYPTION_KEY` is empty. Relative values resolve against `backend/`; use an absolute path on hosts with a mounted disk. |
| `SETUP_ENCRYPTION_KEY` | empty | Fernet key (44-character urlsafe base64, for example from `Fernet.generate_key()`) used to encrypt per-user provider keys saved from `/setup`. When empty the backend generates one in `DATA_DIR/setup.key` (mode `0600`). Set the same value on hosts with ephemeral disks so saved setups survive deploys. |
| `ENABLE_API_DOCS` | `true` | Serve `/api/docs` and `/api/openapi.json`. Set `false` to hide them. |
| `PROBE_CONCURRENCY` | `16` | Parallel model probes during catalog discovery. |
| `PROBE_TIMEOUT_S` | `8` | Timeout for one strict probe request (64 tokens, must return visible text). |
| `CATALOG_TTL_S` | `600` | Seconds before the catalog is considered stale and refreshed in the background. |
| `RUN_BUDGET_S` | `300` | Fallback total relay budget when no mode profile applies. |
| `MODEL_TIMEOUT_S` | `50` | Fallback per-model timeout when no mode profile applies. |
| `MODEL_MAX_TOKENS` | `2600` | Fallback per-model output token budget when no mode profile applies. |
| `RELAY_CHAR_LIMIT` | `16000` | Fallback maximum draft characters passed to the next model when no mode profile applies. |
| `EDITOR_FIRST_TOKEN_TIMEOUT_S` | `0.0` | Legacy first-token cutoff, kept disabled so reasoning models are never cut off before their first visible token. |
| `REQUEST_QUOTA_PER_DAY` | `1000000` | Live-mode daily run limit per account. `-1` disables it. |
| `GLOBAL_DAILY_RUNS` | `-1` | Live-mode daily run limit across all accounts on this process. `-1` disables it. |
| `MAX_UPLOAD_BYTES` | `12582912` | Largest accepted PDF or media file (12 MB). |
| `MAX_UPLOADS_PER_MESSAGE` | `4` | Most files attachable to one prompt. |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated browser origins allowed to call the API. Add custom production frontend domains here. |
| `CORS_ORIGIN_REGEX` | HTTPS subdomains of `vercel.app`, `netlify.app`, `web.app`, `firebaseapp.com` | Regex for preview/static-host origins. Set it to an empty string to disable. |
| `DEMO_DELAY` | `true` | Adds short simulated delays in demo mode. Set `false` for instant tests. |

Quota counters live in memory and reset when the backend process restarts. Demo mode does not use them.

### Frontend Firebase config

These are build-time Vite values. They are safe to expose to the browser (the Firebase web config is not a secret). Copy `frontend/.env.example` to `frontend/.env.local` and set:

```ini
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

In the Firebase console, enable **Email/Password** under Authentication → Sign-in method, and make sure `localhost` (and your deployed host) is listed under Authentication → Settings → Authorized domains.

## How a run works

1. **Resolve the runtime.** `build_provider()` picks the shared env or demo provider once at backend startup. For a signed-in request, `RuntimeManager` checks whether that account has saved provider keys; if so it builds an isolated runtime with every decrypted key, a `MultiProvider` routing table, the union of all keys' working models and the saved selection. A key is decrypted only on the server. If a stored key cannot be decrypted, model and ask routes return `409` until the account saves it again.
2. **Discover and restore.** `GET /api/models` starts discovery if the catalog is stale. For each key the provider adapter lists models and keeps text chat candidates. Shared snapshots load from `DATA_DIR/catalog_snapshot.json` at startup, tagged with endpoint plus a hash of the key (never the key). Setup keys keep their working models in `provider_keys` and refresh through `POST /api/discover`.
3. **Probe.** Each candidate gets `"Reply with OK."` with up to 64 tokens. Only a response with visible non-whitespace text becomes `working`; blank or reasoning-only replies, 429s and errors are kept as `failed` with a short reason. If every probe fails during a refresh, each key (or the shared snapshot) keeps its last known working set with an explanatory note.
4. **Select and validate attachments.** `POST /api/ask` verifies the Firebase token, resolves the caller's runtime, mode, and owner-uploaded attachments. Explicit `model_ids` win; `null` or omitted uses the saved setup's selection across keys, or every working model for env/demo runs. If supplied or saved IDs are all stale, it falls back to all working models instead of failing. PDFs are text-extracted server-side by `core/documents.py` (up to 20,000 characters, with notes for scanned, encrypted, damaged or truncated PDFs) and passed as reference text; other attachments are resolved to base64 data URLs and sent as multimodal content.
5. **Relay.** Each selected model takes one turn in console order inside the mode's per-model timeout and remaining total relay budget. The first model (or the next one after a failure before any draft exists) drafts an answer from the question (including PDF text) and media. Each later model receives the original question plus the current draft and returns a complete improved draft. A model resting in the circuit breaker is marked `skipped` and the draft moves on.
6. **Recover and continue.** A model that errors, times out, refuses, returns empty/reasoning-only output or is skipped records a failure on its port, and the relay continues to the next model with the previous draft. If a model announced visible text and then failed mid-stream, a `restart` event carrying the cycle's previous draft restores it. Three consecutive failures rest a model in the circuit breaker for 60 seconds; a success clears the count.
7. **Finish.** The last successful draft is the final answer. `done` reports the run ID, latency, total selected models, how many passed and `final_model`. If no model produced a draft, the run emits `fail` with an honest message (media-specific when files were attached).
8. **Save.** The console saves a finished run once per run ID to `PUT /api/threads/{id}`. Stopped or failed runs are not saved.

The whole stream is exposed as Server-Sent Events; see [docs/api.md](docs/api.md).

## Docker

Build and start both services from the repository root. Pass `frontend/.env.local` so Vite bakes the Firebase web config into the frontend image at build time:

```powershell
docker compose --env-file frontend/.env.local up --build
```

- Frontend: <http://localhost:8080> (nginx serves the built app and proxies `/api/` to `backend:8000` with buffering off, a 360-second read timeout for Extreme runs, and a 20 MB request limit so 12 MB uploads fit after base64 expansion).
- Backend: <http://localhost:8000> (FastAPI; docs at `/api/docs` when enabled). The container `PORT` defaults to `8000` for Compose and follows the host's `PORT` variable on Render/Railway/Fly.
- The backend reads `backend/.env` if it exists (`env_file` is optional). With no file it runs in demo mode with auth required and no verifier, so sign-in calls fail until Firebase values are supplied.
- Profiles, saved runs, uploads and per-user provider keys (plus the generated `setup.key` unless `SETUP_ENCRYPTION_KEY` is set) persist in the named volume `undux-data`, mounted at `/srv/data` (the container's absolute default for `DATA_DIR`). Relative `DATA_DIR` values resolve against `backend/` on every host.
- Compose overrides `CORS_ORIGINS` to also allow `http://localhost:8080` and `http://127.0.0.1:8080`.

If you run plain `docker compose up --build` without `--env-file` or exported `VITE_FIREBASE_*` variables, the frontend builds without Firebase and the login page says sign-in is not configured. Vite reads these values at build time, so rebuild after changing them. `VITE_API_BASE_URL` is intentionally left empty in the Docker image; nginx proxies `/api` to the backend container.

- The frontend image builds from the repository root because the Dockerfile copies `frontend/`; runtime assets come from `frontend/public/`, so no sibling `assets/` folder is needed. To build the frontend image alone:

```powershell
docker build -f frontend/Dockerfile -t undux-frontend .
```

Runtime assets (brand mark, favicons, share card and screenshots) live in `frontend/public/`, which Vite uses as its `publicDir` in dev, production builds, Docker and standalone `frontend/` deploys. The repository-level `assets/` folder holds design masters and the original reference material; it is not served by the app.

## Deploying

The tested split deployment is **Vercel for the frontend** and a long-running **FastAPI host** (Render, Railway, Fly, or Docker) for the backend. The browser calls the backend directly, which keeps SSE streaming and 12 MB media uploads out of static-host proxy limits.

### Backend host (Render / Railway / Fly / Docker)

- Build with the repository's `backend/` directory as the root. For a Python service: Python 3.12, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. For a Docker service: build `backend/Dockerfile`; it already binds to `$PORT` and defaults to `8000`.
- Set the environment variables in the hosting dashboard. Never upload `backend/.env`:
  - Required for shared live models: `API_KEY`, `API_BASE_URL` (OpenAI-compatible URL, for example `https://integrate.api.nvidia.com/v1`), optional `OPENROUTER_API_KEY`. Accounts can also bring their own keys through `/setup` without any env provider.
  - Required for accounts: `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, and the owner identity `ADMIN_EMAIL` or `ADMIN_UID`.
  - `CORS_ORIGINS`: add your production frontend origin(s), for example `https://your-app.vercel.app`. HTTPS origins on `*.vercel.app`, `*.netlify.app`, `*.web.app`, and `*.firebaseapp.com` are already allowed by the default `CORS_ORIGIN_REGEX`; add custom domains here.
  - Optional: `DATA_DIR=/srv/data` (or mount a persistent disk there on hosts with ephemeral filesystems), `SETUP_ENCRYPTION_KEY` (recommended when the disk is ephemeral so saved setups survive redeploys; otherwise the backend generates `DATA_DIR/setup.key` on first save), `ENABLE_API_DOCS=false`, and Firebase sync credentials (`FIREBASE_STORAGE_BUCKET` plus `FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS`).
- Check `GET https://<backend-host>/api/health`. `"demo": true` or `"provider": "demo"` means the host cannot see `API_KEY`/`API_BASE_URL`; requests to `/api/threads` or `/api/uploads` return `503 Authentication is not configured on the server.` when `FIREBASE_WEB_API_KEY` is missing.
- Use HTTPS for the backend URL. An `http://` backend is blocked as mixed content by a Vercel/Netlify HTTPS page.

### Frontend on Vercel

1. Import the repository in Vercel and set **Root Directory** to `frontend`. The folder is self-contained: `frontend/public/` holds every runtime asset, so deploying with Git integration or with the Vercel CLI from inside `frontend/` serves the same files.
2. Add build-time environment variables in **Project Settings → Environment Variables**:
   - `VITE_API_BASE_URL=https://<backend-host>` (no trailing slash, HTTPS).
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.
3. Keep the Vercel build command `npm run build` and output directory `dist` (already set in `frontend/vercel.json`). The config only rewrites non-API routes to `index.html`; it does not hardcode a backend URL or proxy `/api`.
4. Under Firebase Console → Authentication → Settings → Authorized domains, add your Vercel domain.
5. Redeploy after changing environment variables. Vite bakes `VITE_*` values into the build; existing deployments do not pick up new values automatically.

`frontend/netlify.toml` follows the same model: set `VITE_API_BASE_URL` and `VITE_FIREBASE_*` in Netlify's build environment, and do not add an `/api/*` proxy redirect.

## Project layout

```text
UNDUX AI/
  assets/                   design masters and reference material (not served)
    Api page design/        setup design reference (image + wave video)
    brand/                  master mark, wordmark and large derivatives
    og/                     share card source
  backend/
    app/
      api/                  health, models, ask, account, uploads, setup, admin routes
      adapters/             provider protocol, OpenAI-compatible adapter, demo adapter
      core/                 provider, catalog, modes, graph, relay, documents, breaker, quota, auth, store, setup, vault, SSE
      data/demo_models.json demo port list
      config.py, main.py, schemas.py
    tests/                  pytest suite
    Dockerfile, requirements.txt, .env.example
  docs/
    architecture.md         components, lifecycle, state, security, design notes
    api.md                  endpoints, SSE events, error codes
    screenshots/            admin desk capture (kept out of the served public folder)
  frontend/
    public/                 Vite publicDir: every runtime asset the app references
      brand/                runtime mark, favicons and touch icon
      og/                   runtime share card
      screenshots/          real captures of the running app (capture.mjs rewrites these)
    scripts/                screenshots, brand render, a11y audit, interaction checks, live smoke
    src/
      components/           Masthead, HeroPanel, RunView, ModelPicker, ModelTable, LiquidWaves, Footer, AccountBar, ...
      lib/                  API, SSE, markdown, router, Firebase/cloud, hooks, validation, setup, tests
      pages/                Login, Setup, Landing, Console, Admin
      styles/               tokens, base, landing, console, auth, setup
    Dockerfile, nginx.conf, vite.config.js, .env.example
  scripts/check-banned-words.mjs
  docker-compose.yml
```

## Design

The visual direction is **Signal Desk**: a cool white instrument face, graphite ink and rules, a single signal red used only on the live path and primary actions, square surfaces, Archivo for display, IBM Plex Sans for body copy, and IBM Plex Mono for IDs, ports, and state. It deliberately avoids dark neon, fake metrics, testimonial filler, and decorative gradients. The login page and hidden admin desk share the same tokens, with restrained motion that collapses under reduced-motion preferences.

The `/setup` page is the one deliberate exception, isolated in `frontend/src/styles/setup.css` until the treatment is approved for the rest of the site: a full-bleed white canvas with an inline SVG liquid red-wave background (`components/LiquidWaves.jsx`), a centered card, dot-style model selection, and right-side notifications. Gradients supply the gloss and motion is transform-only on six SVG groups, so it stays smooth on low-end devices; reduced motion holds the ribbons still.

The brand mark is the supplied bull-head emblem: a white knotwork bull head on a signal-red square, framed by a white field and graphite border. `assets/brand/undux-mark-512.png` is the master artwork; `make-brand.mjs` derives the 128 px UI mark, the 64 px favicon raster and `favicon.svg`, the 180 px touch icon, the wordmark PNG and the share card in `assets/`. The runtime copies served by the app are committed under `frontend/public/brand/` and `frontend/public/og/`. The masthead, login page, setup page and footer use the 128 px mark, and `index.html` links the favicon and touch icon.

Accessibility is part of the build: semantic landmarks and headings, a working skip link, visible focus rings, 44px controls, keyboard-operable panels and history, live status regions, reduced-motion fallbacks, and layouts that hold at 320px and 200% zoom. See [docs/architecture.md](docs/architecture.md#design-and-accessibility).

## Notes and limits

- The relay is only as good as the models answering: a bad draft can pass through if the remaining models do not fix it. The pipeline still ensures an honest final answer whenever any selected model succeeds; when every provider call fails, the run ends with a `fail` message instead of a stale or partial draft. Upstream provider outages, 402/429 quota limits and model-specific reasoning-token behavior depend on the provider and model, not on UNDUX AI.
- Discovery and probing results for the shared provider are persisted to `DATA_DIR/catalog_snapshot.json` (per provider key hash) and keep the last known working set when all probes fail. Setup accounts keep their working models per key in SQLite and refresh them through `POST /api/discover`. Quota counters and the circuit breaker are per backend process and in memory. Profiles, runs, upload metadata and provider keys are in SQLite (`DATA_DIR/undux.sqlite3`); saved keys are encrypted with `SETUP_ENCRYPTION_KEY` or `DATA_DIR/setup.key`. Losing that key makes saved setups unreadable (`models` and `ask` return `409` until the account saves its keys again).
- PDF text extraction reads selectable text only. Scanned or image-only PDFs have no extractable text and get a note saying so; encrypted or damaged PDFs also get a note. Extracted text is capped at 20,000 characters per PDF with a truncation note. PDF bytes are never sent to providers.
- Media understanding depends on the provider model. Some models reject image, video or audio content; the error messaging in the run view names that case. Models that do not accept media can still read PDF text because it is sent as plain prompt text.
- Firebase ID tokens are verified by calling Google's Identity Toolkit `accounts:lookup` endpoint with a 45-second cache, so the backend does not need a service-account file.
- The app has no analytics, telemetry, or third-party scripts beyond the Google Fonts stylesheet referenced by `index.html`. Self-host the fonts if you need a fully offline deployment.
- For public deployment, put the API behind TLS, list any custom frontend domain in `CORS_ORIGINS` (or clear `CORS_ORIGIN_REGEX` if you want only explicit origins), and set `ENABLE_API_DOCS=false` if you do not want the schema exposed. Restrict `MAX_UPLOAD_BYTES` if your host has a smaller request limit; an `http://` backend cannot be called from an HTTPS frontend.
