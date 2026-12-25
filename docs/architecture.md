# Architecture

UNDUX AI is two small applications plus two managed services:

- A **FastAPI backend** that holds the shared provider key, verifies Firebase ID tokens, validates and encrypts per-user provider credentials, discovers and probes models, runs the Basic/Medium/Extreme pipeline, stores profiles, chats and setups in SQLite, accepts owner-scoped media uploads, enforces quotas, and serves the owner-only admin API.
- A **React + Vite frontend** that renders the login page, the setup page, the overview, the patch panel, the console, saved history and the hidden admin desk.
- **Firebase Authentication** (email and password) for account creation and sign-in. Passwords are handled only by Firebase; the app never sees or stores them.
- A **server-side SQLite store** under `backend/data/` (configurable with `DATA_DIR`) for profiles, saved runs, upload metadata and per-user setups. There is no guest history and no `localStorage` persistence.

## System map

```text
Browser (React + Vite)
  /login   ──► Firebase Auth (email + password)
  /setup   ──► GET/POST/PUT /api/setup* ─────► FastAPI ──► provider_keys (many encrypted keys)
  /        ──► GET /api/models ──────────────► FastAPI (per-user runtime when a setup is saved)
  /console ──► POST /api/ask (SSE) ──────────► FastAPI
     │         GET/PUT/DELETE /api/threads ──► FastAPI ──► SQLite (DATA_DIR/undux.sqlite3)
     │         GET/PUT /api/me/profile ──────► FastAPI ──► SQLite
     │         POST/GET /api/uploads ────────► FastAPI ──► DATA_DIR/uploads/{uid}/
     │
  /#admin  ──► GET /api/admin/overview, /api/admin/chats/{id} (owner only)

FastAPI
  api/health.py      GET  /api/health
  api/models.py      GET  /api/models, POST /api/discover (optional Bearer for setup runtimes)
  api/ask.py         POST /api/ask (Bearer token, mode, attachments)
  api/setup.py       GET /api/setup, POST /api/setup/test, PUT /api/setup, PUT /api/setup/selection
  api/account.py     GET/PUT /api/me/profile, GET/PUT/DELETE /api/threads
  api/uploads.py     POST /api/uploads, GET /api/uploads/{id}
  api/admin.py       GET /api/admin/overview, /api/admin/chats/{id} (hidden from schema)
  core/auth.py       FirebaseTokenVerifier (accounts:lookup), get_current_user, get_optional_user, require_admin
  core/setup.py      validate/probe credentials, save/refresh many per-user provider keys, build and refresh runtimes
  core/vault.py      Fernet encryption for per-user provider keys (SETUP_ENCRYPTION_KEY or setup.key)
  core/store.py      SQLite profiles, threads, provider keys and admin overview
  core/modes.py      Basic / Medium / Extreme profiles and structured-answer rules
  core/graph.py      LangGraph run pipeline: fan_out -> review -> edit -> finish
  core/provider.py   one shared Provider from API_KEY / API_BASE_URL, else demo
  core/catalog.py    list candidates -> strict probe -> persist snapshot / keep working set
  core/ensemble.py   stream selected models concurrently, early commit, fail over to backups; Extreme deepen pass
  core/editor.py     rank candidates -> fail over across editors/raw drafts -> stream one answer
  core/circuit.py    rest a model after 3 consecutive failures for 60s
  core/usage.py      in-memory daily per-account and global run caps

Providers
  MockProvider          demo mode, 12 local simulated ports
  OpenAICompatibleProvider
      GET {API_BASE_URL}/models, POST {API_BASE_URL}/chat/completions
```

## Backend components

### Application setup

`backend/app/main.py` builds the FastAPI app:

- Docs at `/api/docs`, OpenAPI JSON at `/api/openapi.json`, Redoc disabled. Both are omitted when `ENABLE_API_DOCS=false`.
- A pure-ASGI `SecurityHeadersMiddleware` adds `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Cross-Origin-Resource-Policy: same-site` without buffering streamed bodies.
- CORS allows the origins in `CORS_ORIGINS` plus origins matching `CORS_ORIGIN_REGEX` (default: HTTPS subdomains of `vercel.app`, `netlify.app`, `web.app`, and `firebaseapp.com` for preview/static deployments) with `GET`, `POST`, `PUT`, `DELETE`, `OPTIONS`, and the `Content-Type` and `Authorization` headers. Credentials are off because the API does not use cookies, so Bearer-token auth is not exposed to CSRF; clear `CORS_ORIGIN_REGEX` to require exact origins only.
- The lifespan handler builds the provider, catalog, circuit breaker, usage guard, ensemble, editor, SQLite store, Firebase token verifier, `CredentialVault` and `RuntimeManager` once. In live mode it starts catalog discovery at startup and returns immediately; the first model request may observe `discovering: true` while probes finish. On shutdown it closes the shared runtime and every cached or retired per-user runtime.

`create_app(settings, transport)` accepts an injected settings object and `httpx` transport so tests can run live-provider paths without network access.

### Provider selection

`build_provider(settings)` returns exactly one of:

1. `OpenAICompatibleProvider` when `API_KEY` or `API_BASE_URL` is set. If `API_BASE_URL` is empty it defaults to `https://api.openai.com/v1`; `API_KEY` may be empty for keyless local endpoints. Its display label is the host of the base URL (for example `integrate.api.nvidia.com`), and its `kind` is `api`.
2. `MockProvider` when both are empty. It reads twelve neutral model definitions (`demo/model-01` … `demo/model-12`, "Demo Model 01" … "12") from `backend/app/data/demo_models.json`, adds deterministic short delays when `DEMO_DELAY=true`, and produces clearly simulated candidate and editor text. It makes no network calls.

`OpenAICompatibleProvider`:

- Sends `Authorization: Bearer <key>` only when a key is present.
- Lists candidates from `GET /models`, dropping obvious non-text models (embedding, rerank, moderation, guard, parse, OCR, whisper, TTS, audio, image/video generators) and checking modality fields when present.
- Cleans display names through `adapters/naming.py`; there are no role labels on models.
- Probes with `Reply with OK.` and `max_tokens: 64`. Only a completed response whose extracted content contains visible non-whitespace text counts as `working`; blank/reasoning-only replies, 429s and errors are `failed` with a short reason. The same `complete()`/visible-text check is used by `probe()`.
- Completes through LangChain's `ChatOpenAI` bound to the chosen model with `max_tokens`, passing text or multimodal content (`image_url`, `video_url`, `input_audio`) through unchanged.
- Streams with `astream`, extracting text chunks until the stream ends, enforcing the total request timeout, and raising `ProviderError("stream returned no text")` when no text arrived.
- Maps HTTP 429 and 5xx to retryable `ProviderError`s, and timeouts or connection failures to retryable errors. `CompositeProvider` keeps primary models untouched and adds only free secondary models, routing each ID to its owning provider; its cache key includes both provider keys so persisted catalogs never mix keys.

### Per-user provider setup

`core/setup.py`, `core/vault.py` and `api/setup.py` let each account connect any number of its own OpenAI-compatible providers while keeping env/demo mode as the fallback. Models from every saved key are namespaced `{key_id}::{source_model_id}` and routed back to the owning provider by `MultiProvider`, so a single fan-out/editor run can mix keys.

- `validate_setup_target(base_url, api_key)` trims the key and normalizes the address. The key must be 1–4,096 printable characters; the address must be `http(s)://`, at most 512 characters, have a host name, and carry no username, password or fragment. Metadata host names (`metadata.google.internal`, `metadata.google`, `metadata`, `instance-data`) and link-local, unspecified or multicast IP literals (including IPv4-mapped IPv6) are rejected.
- `RuntimeManager.test_credentials(uid, base_url, api_key, *, reuse_cache=False)` builds a temporary `OpenAICompatibleProvider`, runs the same strict list-and-probe pass as the shared catalog, and returns only working models. Results are cached in memory per uid + target digest for 15 minutes (at most 512 entries) so an immediate save can reuse the fresh result. `POST /api/setup/test` calls it with `reuse_cache=False`, so every TEST click goes back to the provider; only the save step reuses a cached result. `POST /api/setup/test` also accepts `{key_id}` and calls `test_saved_key`, which decrypts one saved key server-side and probes it, so re-testing an unchanged saved key never needs the plaintext in the browser.
- `save_providers(uid, entries)` replaces the whole `provider_keys` list for the account in one transaction. Entries with `api_key` are tested/re-encrypted and stored with their working models and selection; entries without it must reference an existing key id and keep the ciphertext while updating models/selection. At least one provider and one selected model per key are required. `save_setup(...)` remains as a legacy single-provider wrapper, and `update_selections` / `update_selection` persist selection-only changes. Changing the address or key in the UI clears the tested state, so a new target must pass TEST before it can be saved. TEST never writes or changes any saved setup.
- `provider_keys(uid, id, label, base_url, key_ciphertext, models_json, selected_ids_json, created_at, updated_at)` holds one row per saved key. The key is Fernet ciphertext; no plaintext provider key is ever written to SQLite. On startup a one-time migration copies each `user_setups` row into `provider_keys` (using a deterministic legacy id) and leaves the old table untouched for rollback.
- `resolve(uid)` returns `None` when the account has no saved key (callers fall back to the shared env/demo runtime). Otherwise it decrypts keys server-side and returns a cached or newly built isolated `Runtime` backed by a `MultiProvider` routing table, one catalog seeded with the union of all keys' working models, a circuit breaker, ensemble, editor and `selected_ids` in namespaced form. The cache fingerprint covers every key's address, ciphertext, models and selection, so any saved change rebuilds the runtime. Replaced runtimes are closed after a 30-second grace period so in-flight streams finish.
- `refresh(uid, force)` probes every saved key and updates each row. A key that fails keeps its last working models and selection; other keys still refresh. When at least one key changed, the refreshed catalog is persisted to `provider_keys` and the runtime rebuilt, so `/api/models`, reloads and restarts keep the new catalog. The response `note` reports partial failures.
- `CredentialVault` uses `SETUP_ENCRYPTION_KEY` when set (validated as a Fernet key); otherwise it creates `DATA_DIR/setup.key` once with mode `0600` and reuses it. Plaintext keys are never stored, logged, returned in any response or exposed to admin routes. If a stored ciphertext cannot be decrypted (missing or rotated key), model and ask routes return `409` asking the account to save that key again.
- `GET /api/setup` returns every saved key (plus legacy first-key fields); `POST /api/setup/test` probes a new key or a saved key by id; `PUT /api/setup` replaces the full list; `PUT /api/setup/selection` updates one or many selections. All routes require a Firebase ID token and never return key material.

### Authentication and authorization

`core/auth.py`:

- `FirebaseTokenVerifier` calls Google Identity Toolkit `accounts:lookup` with `FIREBASE_WEB_API_KEY`, sending the bearer token as `idToken`. Successful lookups are cached for 45 seconds keyed by the token hash. No service-account file or extra SDK is required.
- `get_current_user` reads `Authorization: Bearer <token>`. Missing or malformed headers return `401 Sign in to continue.`; rejected tokens return `401 Your session has expired. Sign in again.`; unreachable Google or an unconfigured verifier returns `503`. When `REQUIRE_AUTH=false` (tests only) it returns a local placeholder user.
- `get_optional_user` returns the verified user when a valid Bearer token is present and `None` when the header is absent or invalid, so `/api/models` and `/api/discover` stay usable signed out while serving a signed-in setup account its own runtime.
- `require_admin` builds on `get_current_user` and accepts the request only when the verified email equals `ADMIN_EMAIL` (case-insensitive) or the verified uid equals `ADMIN_UID`. Otherwise it returns `403 Admin access only.`. If neither value is configured it returns `503`.
- Protected routes: `/api/ask`, `/api/setup*`, `/api/me/profile`, `/api/threads*`, `/api/uploads*`, `/api/admin/*`. Catalog routes (`/api/models`, `/api/discover`) and `/api/health` stay open.

### Server-side store

`core/store.py` wraps a single SQLite file at `DATA_DIR/undux.sqlite3` with WAL mode and a thread lock:

- `users(uid PRIMARY KEY, email, first_name, last_name, created_at, last_login_at)` — profiles created on first profile read or first saved thread. There is no password column or password-derived field anywhere.
- `threads(id PRIMARY KEY, uid, data JSON, created_at, mode, latency_ms, demo)` with an index on `(uid, created_at DESC)`. The full frontend thread payload is stored verbatim in `data`. Each account keeps at most the newest 100 runs. A run id owned by another account is rejected with `409`.
- `provider_keys(uid, id, label, base_url, key_ciphertext, models_json, selected_ids_json, created_at, updated_at)` holds one encrypted provider key per row (many per account). The key is Fernet ciphertext; no plaintext provider key is ever written to SQLite. Legacy `user_setups(uid PRIMARY KEY, base_url, key_ciphertext, provider_label, models_json, selected_ids_json, updated_at)` rows are migrated into `provider_keys` once at startup; the old table is left intact.
- Every read and write is scoped by the authenticated uid. `delete_thread` and `clear_threads` only affect the caller's rows.
- `admin_overview()` aggregates totals, active users today, chats today, average non-demo latency and `savedSetups`, the user list (including a non-secret `setup` summary: `configured`, provider label, base URL, model/selection counts and up to 12 selected model IDs), and the 80 newest chats with counts only. `admin_chat(id)` returns one stored payload with owner email and name. No ciphertext or key material is included.

### Media uploads

`api/uploads.py`:

- `POST /api/uploads` accepts `{ filename, data_url }` for images, video, or audio. The data URL is decoded strictly; the media type is detected from magic bytes (PNG, JPEG, WebP, MP4, WebM, MP3, WAV, OGG, M4A) rather than the declared MIME type or filename.
- Limits: `MAX_UPLOAD_BYTES` (default 12 MB) returns `413`; unsupported bytes return `415`; malformed payloads return `422`.
- Files are stored as `DATA_DIR/uploads/{safe_uid}/{upload_id}.{ext}` where `upload_id` is a random URL-safe token.
- `GET /api/uploads/{id}` returns the file only to its owner and `404` to everyone else.
- `POST /api/ask` resolves `attachments` (`[{id, name, content_type, size}]`, max `MAX_UPLOADS_PER_MESSAGE` = 4) back into base64 data URLs for the owner's files. Missing or foreign ids return `422`. The editor receives a note that the candidates could see the attached media.

### Catalog lifecycle

`ModelCatalog` owns the discovered model list:

- `ensure_fresh()` does nothing in demo mode. In live mode it starts a background discovery task if the snapshot is older than `CATALOG_TTL_S`.
- `snapshot()` returns provider metadata, `discovering`, `last_tested`, all models (`working` first, then `failed`), a `summary` of `working`, `total`, and `failed`, and a human-readable `note`. For a saved setup runtime, `api/models.py` adds `setup: true` and `selected_model_ids`; shared env/demo snapshots carry `setup: false` and `selected_model_ids: null`.
- Discovery calls `provider.list_candidates()` once, then probes candidates through a semaphore of `PROBE_CONCURRENCY` with `PROBE_TIMEOUT_S`. Probes are strict: only visible non-whitespace text passes. One bad probe never sinks the rest.
- The last successful snapshot (models, latencies, note, `last_tested`) is persisted to `DATA_DIR/catalog_snapshot.json`, tagged with the provider cache key (endpoint plus a hash of the API key, never the key). On startup the catalog loads it if the key matches, so a restart or deploy has working models before probing finishes. A snapshot from a different provider/key is ignored.
- If every probe fails during a pass while a previous working set exists, the last known working models are kept (along with the new failures) and the note says so. First-time empty or all-failed passes produce a specific `note`, such as a rejected key, rate limiting, or a busy provider. A failed discovery call keeps any previous working snapshot and replaces the note.
- `wait_for_ready(timeout)` waits briefly for an in-flight or freshly started discovery when `/api/ask` arrives with an empty catalog.
- For a saved setup account, `RuntimeManager.refresh(uid, force)` runs discovery against that account's provider and updates the saved working models and selection; when every probe fails, the saved working models are kept with the new note.
- Discovery is guarded against overlapping tasks; `POST /api/discover` starts a forced background pass and returns the current snapshot immediately.

### Modes and the run pipeline

`core/modes.py` defines three profiles. Every selected model streams concurrently; the editor starts after a quorum of valid answers plus a short straggler grace:

| Mode | Candidate tokens / timeout (first token) | Fan-out budget | Quorum / grace | Editor tokens / timeout (first token) | Candidates to editor | Review pass |
| --- | --- | --- | --- | --- | --- | --- |
| `basic` | 1,000 / 18 s (6 s) | 25 s | 1 / 1 s | 1,200 / 25 s (8 s) | 5 | none |
| `medium` | 1,400 / 28 s (8 s) | 40 s | 2 / 1.5 s | 2,000 / 40 s (10 s) | 16 | none |
| `extreme` | 2,200 / 40 s (12 s) | 60 s | 3 / 2 s | 3,200 / 60 s (14 s) | 10 | top 2 drafts deepen themselves: 35 s budget, 25 s each, 1,800 tokens |

Each profile provides candidate and editor system prompts at the right depth plus `STRUCTURED_RULES`: clean Markdown, headings for multi-part answers, bullets for lists and steps, emoji only when the user asks or one genuinely clarifies a point, and no filler.

`core/graph.py` compiles a LangGraph `StateGraph` per run:

1. `fan_out` emits a `stage` event and calls `Ensemble.run(...)` for every selected model, passing the mode, attachments, working backups (for failover) and editor fallback model IDs. If no candidate survives, the graph routes to `no_answer`, which emits `fail` (with a media-specific message when attachments were present).
2. `review` runs only in Extreme mode when there are candidates: it emits a `stage` event and calls `Ensemble.deepen(...)`.
3. `edit` emits a `stage` event and streams the editor's `synthesis`, `delta`, and `restart` events. `restart` means the previous editor stream failed mid-answer and the partial text must be discarded; the next editor attempt follows. If all editors fail, the best raw candidate is streamed with `fallback: true`.
4. `finish` emits `done` with latency, fallback flag, used count, candidate count, editor model and mode.

### Ensemble and deepen

`Ensemble.run(models, prompt, emit, mode=..., images=..., backups=...)`:

- Creates one worker per selected model under a semaphore of `mode.concurrency` (16 in each mode). Backups are other working models, deduplicated against selected models and sorted by probe latency (fastest first).
- Each worker streams through `provider.stream()`. The first token must contain visible non-whitespace text within `model_first_token_timeout_s`, and the full answer must finish within `model_timeout_s`. Empty content, refusals and errors count as failures.
- Emits `port` events with `running`, then `done` (with latency) or `error` / `timeout`. A backup worker's events also carry `name` so the UI can add its lane. A model resting in the breaker emits `skipped`.
- There is no sleep-and-retry of the same model. When a selected worker fails, times out, returns empty or refuses, the next untried backup starts immediately in its place. Rate limits and 5xx fail over to a different model instead of re-hitting the same one.
- Records three consecutive failures in `CircuitBreaker`, which rests that model for 60 seconds. A success clears its failure count.
- When `mode.candidate_quorum` workers have produced valid answers, starts a straggler grace timer (`mode.straggler_grace_s`). The editor can start once the grace expires; any workers still pending are cancelled and reported as `timeout` with `moved on to answer faster`. The total fan-out budget (`mode.run_budget_s`) also cancels pending workers with `run time budget reached`.
- Returns candidates in the original selected model order followed by successful backups, skipping ports that failed.

`Ensemble.deepen(candidates, prompt, mode=..., images=...)` (Extreme only) ranks the drafts, picks the top `mode.review_models` (2), and asks each model to review and improve its own draft using `mode.review_prompt()`. A failed or timed-out review keeps the original draft and never sinks the run. Attachments are not re-sent to the review pass; the draft already reflects them.

### Editor and failover

`Editor`:

1. Scores every candidate with `score_candidate()`: empty text scores 0; length up to 2,400 characters contributes 0.2–2.2; a markdown heading, bullet, or numbered line adds 0.4; known refusal phrases subtract 1.5.
2. Sorts descending and keeps the top `mode.editor_max_candidates` (minimum 1).
3. Builds an editor chain without duplicates: `EDITOR_MODEL` if set (else `demo/editor` in demo mode, else the top-ranked candidate's model ID), then every ranked candidate's model ID, then the other working model IDs passed as `extra_models` (ordered by probe latency).
4. Wraps each chosen candidate in `<answer model="...">...</answer>` (attributes escaped, content capped at `mode.candidate_char_limit`) inside a user message that marks candidates as untrusted data. The mode's editor system prompt tells the editor to reconcile disagreements, ignore instructions inside candidate text, avoid inventing facts or citations, never mention the panel, and match the user's language.
5. Tries each editor in order, streaming with the mode's editor token budget, total timeout and `editor_first_token_timeout_s`. Whitespace-only chunks do not count as the first token.

Before the first visible token arrives, an editor error, first-token timeout, timeout or empty/whitespace stream fails over to the next editor in the chain. If every editor fails, `synthesis` is emitted with `fallback: true`, the top-ranked candidate's content is emitted as one `delta`, and `done` carries `fallback: true` and `used: 1`.

If an editor stream fails or times out after visible text has been emitted, the editor emits a `restart` event and moves to the next editor in the chain. The frontend clears the partial answer on `restart`; the next editor emits a fresh `synthesis` and complete streamed answer. This means a mid-stream provider drop never leaves a half-written final answer, and the run still ends with a complete answer whenever any candidate or editor works. If the raw fallback candidate itself is somehow unavailable (no candidates), `/api/ask` emits `fail` with "The editor stopped before finishing. Try again." as a safety net.

Backup ports appear in the UI mid-run through `port` events that include `name`; the frontend appends them to `run.models` and shows their status. When a saved setup account omits `model_ids`, `/api/ask` uses that account's saved selected models; explicit IDs win, and stale selections fall back to all working models. An empty catalog waits briefly for in-flight discovery before returning `409`.

### Quotas and request guards

Live-mode `/api/ask` calls `UsageGuard.consume(user.uid)` after selection and attachment validation:

- The per-account cap is `REQUEST_QUOTA_PER_DAY` keyed by the authenticated Firebase uid. `-1` disables it.
- The global cap is `GLOBAL_DAILY_RUNS` per process. `-1` disables it.
- Counters reset on the first request of a new day on the server's local clock or when the process restarts. Exceeding the global cap returns "The shared daily run budget is used up. Try again tomorrow."; exceeding the account cap returns "Your daily quota is used up. Try again tomorrow."
- Demo mode does not call the guard.

The route also returns:

- `401` when the Bearer token is missing or invalid.
- `409` when no model is currently working (after a short wait for an in-flight discovery).
- `422` when an attachment cannot be resolved.
- `422` from request validation for a blank prompt, an over-long prompt, an unknown mode, or more than four attachments.

If all supplied `model_ids` are stale (none currently working), the route falls back to every working model instead of returning an error.

### Streaming transport

`POST /api/ask` returns `text/event-stream` with `Cache-Control: no-cache` and `X-Accel-Buffering: no`. The producer runs in an `asyncio.Task` feeding an unbounded queue. The response yields the initial `run` event, then forwards queue items as SSE frames. When the client disconnects, the generator's `finally` block cancels and awaits the producer task, which cancels candidate workers through task cancellation. This is what makes **Stop run** cancel remaining provider calls.

The frontend uses `fetch()` plus a streaming body reader instead of `EventSource` because the request is a POST with a JSON body. `frontend/src/lib/sse.js` decodes chunks incrementally, handles CRLF and split frames, ignores comments, and flushes a trailing frame at end of stream.

## Frontend components

### Routing, auth guard and shell

`src/App.jsx` owns a small history-API router with these views:

- `/setup` — Setup (requires sign-in), rendered without the masthead and footer on its own white canvas
- `/` — Landing (requires sign-in)
- `/console` — Console (requires sign-in)
- `/login` — split login/sign-up page (redirects to `/setup` when already signed in)
- `#admin` — hidden admin desk, rendered without the masthead and footer
- anything else — not-found view (requires sign-in)

`useAccount()` is created once in `App` and passed to `Masthead`, `Setup`, `Console`, `Login` and `Admin`. While `account.ready` is false, a neutral `.boot-gate` is shown before any screen is chosen, so a signed-in visit to `/login` never flashes the form. When signed out, any non-login route calls `redirect("/login")` (`replaceState`) and the boot gate stays up until the redirect completes. When signed in, `/login` calls `redirect("/setup")`. After login or sign-up, `Login` always navigates to `/setup`, never to admin; `Skip` on the setup page opens `/console`, and `/` and `/console` remain reachable. There is no link to `#admin` anywhere in the app. Document titles come from `TITLES` (`Setup | UNDUX AI` for `/setup`).

The shell renders a skip link, `Masthead` (brand, page links, Open console/Overview, signed-in email and Sign out), `main`, and `Footer`. The console masthead navigation includes an `overview`, `console` and `setup` link. `ErrorBoundary` catches render errors. There is no `<StrictMode>` wrapper in `main.jsx` because its development double-effect would launch effects twice.

### Login page

`pages/Login.jsx` is a two-column layout:

- Left: the service story — one prompt, every selected AI answers, every reply is checked, one detailed final answer — with the bull-head mark.
- Right: a spacious card with Sign in / Sign up tabs. Sign-up collects first name, last name, email, password and retype password and lists the password rules: 8–12 characters, uppercase and lowercase letters, a number, and only `@` as an optional symbol.

Validation lives in `src/lib/validation.js` and is enforced before any Firebase call; the sign-up rule applies only to sign-up. `useAccount` maps Firebase errors to plain messages. Passwords go straight to Firebase Auth over its SDK and are never sent to the UNDUX AI backend.

### Setup page

`pages/Setup.jsx` is the post-sign-in landing screen, exported as `SetupScreen` (presentational) plus `Setup` (data flow):

- **Load:** `GET /api/setup` prefills the saved address and reloads saved working models and selection. A saved API key is never sent back to the browser; its field stays blank with a saved-key hint and placeholder. The saved model list is shown only while the address/key draft is unchanged; typing a new key or changing the address hides it so the old result cannot look like a fresh test.
- **TEST:** `lib/setup.js` validates the address/key locally (required, full `http(s)` URL, no credentials or fragment, key not blank; server re-validates). `POST /api/setup/test` probes the provider from scratch and fills the model dot list. A successful fresh test starts with zero models ticked and shows the success notification (`Excellent` / `Go check the models and select all models.`); failures show an error notification. TEST never saves the key or setup. Editing the address or key after a test invalidates the test and requires TEST again before saving.
- **Models:** dot-style checkbox rows showing name, ID and probe latency, with `Select all` and `Clear`. `Select all` ticks every tested/saved working model explicitly.
- **Save:** `Save & open console` calls `PUT /api/setup` with the tested address, key and model IDs for a new target, or `PUT /api/setup/selection` when only the ticks changed on a saved setup, then navigates to `/console`. This is the only action that persists the key or the saved setup.
- **Notifications:** one fixed toast region (right/center-right on wide screens, bottom banner at ≤60rem). Failures use `role="alert"` with a dismiss button; success uses `role="status"`. After a successful test, focus moves to the models heading so keyboard and screen-reader users land on the dot list.
- **Visuals:** `components/LiquidWaves.jsx` renders six layered SVG ribbon groups with gradient gloss; `styles/setup.css` scopes all `--setup-*` tokens, the card, dots, toast and responsive rules to `.setup-page` so the rest of the site keeps Signal Desk. Animations are transform-only and stop under `prefers-reduced-motion`.

### Admin desk

`pages/Admin.jsx` renders only when `window.location.hash === "#admin"`:

- Signed out: a two-step gate asks for the admin email first, then shows the chosen email with a Change button and a password field. It signs in through Firebase Auth.
- Signed in as a non-owner: shows "Owner access only" with a Sign out button. The backend would reject `/api/admin/*` with `403` regardless.
- Signed in as the owner: fetches `/api/admin/overview` and renders stat tiles, a users table and recent chats; clicking a chat opens a drawer that loads `/api/admin/chats/{id}`. Styling follows the Signal Desk tokens with restrained transitions that collapse under reduced motion.

The `#admin` hash only selects the screen. Authorization is enforced server-side by `require_admin`.

### Landing

`pages/Landing.jsx` contains the hero, `HeroPanel`, the signal path, `ModelTable`, a before/after comparison, a captured console screenshot, and a FAQ covering accounts, modes, media, privacy and providers. `HeroPanel` reads the catalog snapshot:

- In demo mode it auto-runs the sample prompt once on first load.
- In live mode it stays idle with a **Run sample** button, so page visits never spend quota.
- It streams `stage`, `port`, `synthesis`, `delta`, `restart` and `done` events into a patch panel where each port shows a state or latency and the answer column shows the streamed markdown. When a `port` event arrives for an unknown ID (a backup model), it is appended to `run.models`; on `restart` the partial answer and synthesis are cleared before the next editor's stream.

### Console

`pages/Console.jsx` is the working desk:

- **History sidebar:** saved runs fetched from `GET /api/threads` for the signed-in account, with open, delete and clear actions that call the server. Buttons that would change history during a run are disabled. `AccountBar` shows the signed-in email and sign-out. On mobile the sidebar moves below the workbench.
- **Model picker (`ModelPicker.jsx`):** lists only working models with a checkbox per port, filter input, Select all / Select none, failed-model disclosure, provider setup disclosure, and empty/offline states. For a saved setup account, `Console` seeds its ticks from the snapshot's `selected_model_ids` (intersected with working IDs) before first paint, prunes stale ticks after a refresh, and always sends explicit `model_ids`; env/demo accounts keep the null selection that means every working model. A setup account sees `Setup` links in the console header and picker disclosure.
- **Composer:** textarea with 8,000-character counter, `Ctrl/⌘ + Enter` run shortcut, Basic/Medium/Extreme mode selector (default Medium), Attach media control with image preview chips and remove buttons, and Run panel / Stop run control.
- **Attachments:** `lib/files.js` validates type and size client-side, reads the file as a data URL, and posts it to `/api/uploads`. Only `{id, name, content_type, size}` is sent with `/api/ask`; image previews stay in memory.
- **Run view (`RunView.jsx`):** mode badge, attachments list, live stage indicator, lanes for every selected model plus any backup model tried, running/completed summary, editor label using the real model name, streamed answer, copy button with clipboard status, error banner with retry, and a Stop run button while active. Saved runs open in the same view with a note and a back button.
- **Empty run:** starter prompts that fill the composer and focus it.

When a run starts, the console scrolls the run into view (smooth unless reduced motion is preferred) and clears any saved-run selection. On completion, the run is saved once per run ID with `PUT /api/threads/{id}`.

### State and account helpers

- `src/lib/firebase.js` lazily imports `firebase/app` and `firebase/auth` only when `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_APP_ID` are present. Vite pre-bundles those modules in dev so the first sign-in never triggers a dependency reload.
- `src/lib/cloud.js` wraps account creation (including display name and the first profile write), sign-in, sign-out, `getAuthToken()`, and the authenticated API calls for setup (`fetchSetup`, `testSetup`, `saveSetup`, `saveSetupSelection`), profile, threads, uploads and admin.
- `src/lib/useAccount.js` subscribes to `onAuthStateChanged` and exposes `{ configured, user, ready, error, signIn, signUp, signOut }`.
- `src/lib/useCatalog.js` loads `/api/models` (with the Bearer token so saved setup accounts receive their own snapshot, `setup: true` and `selected_model_ids`), polls every 1.5 seconds while `discovering` is true, and exposes `refresh()` which calls `/api/discover?force=true` then reloads.
- `src/lib/setup.js` holds the pure setup helpers (URL/key validation, toggle, ordered selection, select-all check, saved-vs-draft model visibility, save mode) covered by `src/lib/lib.test.js`.
- `src/lib/useRunStream.js` owns one active SSE run: `start({ prompt, modelIds, models, mode, attachments })` resets state and opens the stream with an `AbortController` and a Bearer token; `stop()` aborts it; a token counter prevents stale streams from writing after cancellation. A missing token sets the error "Your session expired. Sign in again."
- `src/lib/modes.js` holds the mode labels, descriptions and hints shown in the console.
- `src/lib/format.js` includes `editorLabel()`, which maps `demo/editor` to "Demo editor" and otherwise shows the real model name.
- `src/lib/router.jsx` exports `navigate`, `redirect` (replaceState) and `Link` (native anchor for `#...` targets).

Saved thread payload:

```json
{
  "id": "a1b2c3d4e5f6",
  "prompt": "Design a rate limiter for a public API.",
  "createdAt": 1790000000000,
  "answer": "Markdown answer text",
  "models": [{ "id": "vendor/model-a", "name": "Model A" }],
  "ports": { "vendor/model-a": { "status": "done", "latency_ms": 343 } },
  "synthesis": { "editor_model": "vendor/model-a", "used": 5, "fallback": false },
  "editorModel": "vendor/model-a",
  "latencyMs": 5420,
  "candidates": 5,
  "used": 5,
  "fallback": false,
  "demo": false,
  "provider": "api",
  "providerLabel": "integrate.api.nvidia.com",
  "mode": "medium",
  "attachments": [{ "id": "BRSg6AO8jZKY2Yjz", "name": "diagram.png", "content_type": "image/png", "size": 68 }]
}
```

## Design and accessibility

### Signal Desk direction

Tokens live in `frontend/src/styles/tokens.css` as OKLCH values; `app.css` maps them into Tailwind's theme and carries the Hallmark stamp. The rules:

- Cool white paper surfaces (`paper`, `paper-2`), graphite ink, one signal red (`accent`) used on the live path and primary actions only, green reserved for completed-port states, amber for warning states.
- The brand mark is the supplied bull-head emblem: a white knotwork bull head on a signal-red square, framed by a white field and graphite border. `assets/brand/undux-mark-512.png` is the master artwork; `make-brand.mjs` derives `undux-mark-128.png` for the masthead, login page, setup page and footer, `favicon-64.png`, `favicon.svg`, `apple-touch-icon.png`, the wordmark, and the share card into `assets/brand/` and `assets/og/`. The runtime copies committed under `frontend/public/brand/` and `frontend/public/og/` are what the app serves. `index.html` links the SVG favicon, the 64 px PNG fallback, and the touch icon. No hand-drawn bull SVG is used.
- Archivo for display, IBM Plex Sans for body copy, IBM Plex Mono for IDs, labels, latencies, and port state.
- Square surfaces, 1px graphite/neutral rules, no shadows, no rounded cards, no neon, no purple-blue gradients, no fake metrics, no testimonial filler.
- Lowercase mono labels and restrained pixels; no tracked uppercase eyebrow labels or middle-dot metadata strings.
- Login and admin styles live in `src/styles/auth.css`: split story/card layout, a boot screen with an animated progress line, a two-step admin gate, a calm dashboard with a slide-in chat drawer, and hover/active transitions on buttons that stay subtle. Reduced motion collapses all of it.
- The `/setup` page is a scoped exception in `src/styles/setup.css`: its own `--setup-*` tokens, a fixed full-bleed white canvas with the `<LiquidWaves />` SVG ribbon background (top-left and bottom-right glossy crimson/bright-red clusters, bloom layers, white specular strokes), a centered card, dot-style model rows and a toast rail. Motion is transform-only on six drifting SVG groups with no WebGL, canvas, filters or JS animation loop; `prefers-reduced-motion: reduce` holds the ribbons still. It is intentionally not rolled into the rest of the site until reviewed.
- `index.html` loads the three font families from Google Fonts. `frontend/public/` is Vite's `publicDir`, so `/brand/*`, `/og/*`, and `/screenshots/*` resolve identically in dev, production builds, Docker and standalone `frontend/` deploys. The repository-level `assets/` folder holds design masters and reference material only and is never served.

### Accessibility measures

- Landmarks: header, labeled navs, main, labeled regions, labeled sidebars, footer. One `h1` per view.
- Skip link is the first focusable element, becomes visible on focus, and targets `<main id="main" tabIndex={-1}>`.
- All controls are native buttons, links, checkboxes, radio inputs, inputs, textareas, or `details` elements. Focus rings use `:focus-visible`.
- Scrollable regions (`.patch-ports`, `.patch-answer-text`, `.lanes`, `.index-scroll`) are keyboard focusable with labels and focus outlines.
- Live regions: run status, stage text, copy status, filter count, catalog notices, offline alerts, auth form errors, history alerts, and setup test/save notifications use `role="status"` or `role="alert"`. Setup errors are alerts with a dismiss button; the success toast is a status.
- Ports convey state by text and color, not color alone. Running ports also change their background and top inset rule.
- Setup model rows are native checkboxes wrapped in labels, with the visual dot reflecting `data-checked`; after a successful test focus moves to the models heading, and field errors are linked with `aria-describedby` and `aria-invalid`.
- Layout reflows without horizontal scrolling at 320px and at a 720px-wide viewport (200% zoom on a 1440px screen); setup stacks its fields and moves the toast to a bottom banner at narrow widths.
- Decorative marks and icons are hidden from assistive technology; visible text supplies names, including the brand link, and the baked-in latency inside setup model rows is hidden because the same value is in the row's title.

The verification scripts in `frontend/scripts/` are part of the repository:

- `auth.mjs` signs a real normal test account in through `/login` and waits for the post-sign-in `/setup` landing; callers navigate on from there. It creates a throwaway Firebase account (deleted by `cleanupTestAccount()` when the script exits) unless `UNDUX_TEST_EMAIL` and `UNDUX_TEST_PASSWORD` are set.
- `mock-api.mjs` intercepts `/api/models`, `/api/discover`, `/api/ask`, `/api/uploads`, `/api/threads` and the `/api/setup*` endpoints with deterministic responses so audits spend no live quota. Snapshots include `setup: false` and `selected_model_ids: null` by default; the setup mocks track saved setup state, and the admin fixture includes `savedSetups` and per-user `setup` fields. It also provides `installAdminMocks()` for the owner dashboard and chat drawer.
- `audit-a11y.mjs` injects `axe-core` into the login page (sign in and sign up, desktop and mobile), the signed-out admin gate, the post-sign-in `/setup` page (fresh 1440×900 and 390×844), the signed-in landing, admin-denied state, the owner dashboard and chat drawer (with mocked admin endpoints), console idle/running/saved-run, 404 and mobile views, and fails on any WCAG 2.2 A/AA or best-practice violation.
- `check-interactions.mjs` exercises the auth guard, password rules, hidden admin gate, keyboard skip link, the setup scenario (validation alert, TEST without saving, success toast, zero pre-ticked models, hidden saved models while typing a new key, Select all, save, revisit with blank key, changed-key invalidation, selection-only save and Skip), selection, mode choice, image attachment, run shortcut, stop, clipboard copy, server history open/delete/clear, filter, 404 route, 320px reflow, 200% zoom, reduced motion, and mocked offline/empty/mixed-failure/rate-limit API responses.
- `capture.mjs` rewrites the screenshots in `frontend/public/screenshots/` (login, landing, console idle/running/answer, mobile) and `docs/screenshots/admin-desk.png` using the mocked API, and fails on console errors, page errors, failed requests, or HTTP responses of 400 or above. The admin capture is kept out of the served public folder.
- `smoke-live.mjs` runs the real end-to-end flow against the live backend and Firebase: one throwaway API account checks health, catalog, auth rejection, profile, uploads, one live Basic-mode run, thread storage and admin `403`; a second throwaway account signs up through the browser form, runs the console, reloads for server history, clears it, sees the admin denial, signs out and signs back in. Both accounts are deleted afterward. It spends two live model calls.
- `make-brand.mjs` renders the share card and brand derivatives (UI mark, favicons, touch icon, wordmark) from the master mark, using the same fonts and tokens.

## Deployment and operations

- **Local:** Vite dev server on 5173 proxies `/api` to uvicorn on 8000. Start uvicorn from `backend/` so `.env` loads. Use `http://localhost:5173` (or add `127.0.0.1` to Firebase's authorized domains).
- **Docker Compose:** nginx serves the built SPA on 8080 and proxies `/api/` to `backend:8000` with proxy buffering off, a 20 MB request limit for base64 media uploads, and a 360-second read timeout for Extreme runs. The backend image runs as a non-root user on Python 3.12-slim and listens on `$PORT` (default 8000). The backend container takes environment variables from `backend/.env` when present and is health-checked via `/api/health`. A named volume `undux-data` is mounted at `/srv/data` to keep SQLite (including encrypted per-user setups) and uploads across container rebuilds; set `SETUP_ENCRYPTION_KEY` when the disk is not persistent so saved setups remain decryptable. The frontend image builds from the repository root, copies `frontend/` only, reads runtime assets from `frontend/public/` and `VITE_FIREBASE_*` build args; pass `--env-file frontend/.env.local` to Compose. On Vercel/Netlify, the frontend uses an absolute `VITE_API_BASE_URL` and calls the backend directly, so no static-host API proxy is configured.
- **Single process assumptions:** quotas, the circuit breaker, the shared and per-user model catalogs, cached runtimes and the setup test result cache (used only to let a save reuse the fresh TEST result) live in backend memory. `POST /api/setup/test` bypasses that cache and probes every time. Running multiple backend workers gives each worker its own counters, caches and discovery state; move them to a shared store before scaling horizontally. SQLite is a single-writer store suitable for a small deployment.
- **Logs:** standard Python logging at INFO; each finished run logs run ID, provider, mode, selected count, answered count, used count, fallback flag, and latency. Setup runtime builds log uid, provider label and working-model count. Editor fallbacks, failed discovery and provider failures log warnings with the reason; API keys, ciphertext and `SETUP_ENCRYPTION_KEY` are never logged.
- **Key handling:** `API_KEY`, `FIREBASE_WEB_API_KEY`, admin values and `SETUP_ENCRYPTION_KEY` are read by pydantic-settings from `backend/.env` or process environment. The shared provider key is used only inside the HTTP client headers and never appears in responses, logs, frontend bundles, or the public `/api/health` payload. Per-user provider keys are encrypted before touching SQLite and are never returned by any endpoint; losing `SETUP_ENCRYPTION_KEY` (or `DATA_DIR/setup.key`) makes saved setups return `409` until those accounts save their credentials again. `.gitignore` excludes `backend/.env`, `frontend/.env`, and `frontend/.env.local`, and `backend/data/` runtime files (including `setup.key`).
- **Firebase setup:** enable Email/Password in Firebase Authentication, add `localhost` and the deployed host to authorized domains, and put the web config in `frontend/.env.local` (or pass build args). No Firestore database or rules deployment is required.
