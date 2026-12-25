# API reference

Base URL in local development: `http://127.0.0.1:8000` (Vite proxies `/api` from `http://localhost:5173` to this address). Interactive OpenAPI documentation is served at `/api/docs` with the schema at `/api/openapi.json` when `ENABLE_API_DOCS=true`. Admin routes are excluded from the schema.

All request and response bodies are JSON unless stated otherwise. Errors use FastAPI's standard shape:

```json
{ "detail": "Human-readable message" }
```

Request validation errors (HTTP 422) use FastAPI's list form:

```json
{
  "detail": [
    {
      "type": "string_too_long",
      "loc": ["body", "prompt"],
      "msg": "String should have at most 8000 characters",
      "input": "..."
    }
  ]
}
```

## Authentication

Every endpoint except `GET /api/health`, `GET /api/models`, and `POST /api/discover` requires a Firebase ID token:

```text
Authorization: Bearer <Firebase ID token>
```

The token comes from the signed-in browser session (`user.getIdToken()`). The backend verifies it by calling Google Identity Toolkit `accounts:lookup` with `FIREBASE_WEB_API_KEY`, caches the result for 45 seconds, and derives the account's `uid` and `email` from the verified record. Passwords never reach this API. `GET /api/models` and `POST /api/discover` accept the header optionally: with a valid token for an account that has a saved setup they serve that account's own provider runtime, and without one (or when the header is absent or invalid) they use the shared env/demo catalog.

| Status | Meaning |
| --- | --- |
| `401` | Missing, malformed, expired, or invalid token. `detail` is `Sign in to continue.` or `Your session has expired. Sign in again.` |
| `403` | Signed in, but not the owner, on `/api/admin/*`. `detail` is `Admin access only.` |
| `503` | Token verification is not configured or Google could not be reached. |

When `REQUIRE_AUTH=false` (tests only), account routes use a local placeholder user.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | no | Process liveness and active provider summary. Never includes keys. |
| `GET` | `/api/models` | optional | Return the catalog snapshot: the caller's saved setup runtime when a valid token maps to one, otherwise the shared catalog (starting a background refresh when stale). |
| `POST` | `/api/discover` | optional | Start a forced catalog discovery pass and return the snapshot immediately. |
| `POST` | `/api/ask` | yes | Relay one prompt through the selected working models in order and stream results as SSE. |
| `GET` | `/api/setup` | yes | Read the caller's saved provider setup (never the API key). |
| `POST` | `/api/setup/test` | yes | Validate an API address and key, probe the provider and return its working models. |
| `PUT` | `/api/setup` | yes | Verify, encrypt and save the caller's provider setup with a model selection. |
| `PUT` | `/api/setup/selection` | yes | Update the saved model selection without resending the API key. |
| `GET` | `/api/me/profile` | yes | Read the caller's profile, creating it on first access. |
| `PUT` | `/api/me/profile` | yes | Update the caller's first and last name. |
| `GET` | `/api/threads` | yes | List the caller's saved runs, newest first (up to 100). |
| `PUT` | `/api/threads/{thread_id}` | yes | Save or update one run owned by the caller. |
| `DELETE` | `/api/threads/{thread_id}` | yes | Delete one run owned by the caller. |
| `DELETE` | `/api/threads` | yes | Clear all saved runs for the caller. |
| `POST` | `/api/uploads` | yes | Upload one image, PDF document, video, or audio file as a base64 data URL. |
| `GET` | `/api/uploads/{upload_id}` | yes | Fetch an uploaded media file owned by the caller. |
| `GET` | `/api/admin/overview` | owner | Dashboard stats, users and recent chats. |
| `GET` | `/api/admin/chats/{thread_id}` | owner | Full stored payload for one chat. |

All responses include `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Cross-Origin-Resource-Policy: same-site`.

---

## `GET /api/health`

Response `200`:

```json
{
  "status": "ok",
  "provider": "api",
  "provider_label": "integrate.api.nvidia.com",
  "demo": false,
  "editor_model": null,
  "working_models": 5
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `status` | `"ok"` | Always `ok` when the process answers. |
| `provider` | string | `api` when `API_KEY` is set, `demo` otherwise. |
| `provider_label` | string | Host of `API_BASE_URL` (for example `integrate.api.nvidia.com`) or `Demo mode`. |
| `demo` | boolean | `true` when no provider key is configured. |
| `editor_model` | string or null | Deprecated, always `null`. Runs use a sequential relay across the selected models and have no separate editor model. |
| `working_models` | integer | Count of working models currently in the catalog snapshot. |

The endpoint does not return the provider key, base URL, or environment values.

---

## `GET /api/models`

Returns the current `CatalogSnapshot`.

Behavior:

- **Saved setup runtime (optional Bearer token):** when the token belongs to an account with saved provider keys, the response comes from that account's isolated runtime: `setup` is `true`, `selected_model_ids` lists the saved namespaced selection, `providers` describes every saved key, and the models are the union of all keys' working models. Each model's `id` is namespaced as `{key_id}::{source_model_id}` so one run can mix models from different keys, and `models[].provider_key_id`/`provider_label`/`source_model_id` identify the owning key and its original model id. Nothing about `API_KEY`, `API_BASE_URL` or the shared catalog is used for that response.
- **Demo mode:** returns twelve working simulated models with ids `demo/model-01` … `demo/model-12`. `last_tested` and every model's `latency_ms` are `null`, `discovering` is `false`, `setup` is `false` and `selected_model_ids` is `null`.
- **Live mode:** calls `ensure_fresh()`. If the catalog has never been tested, or the last test is older than `CATALOG_TTL_S`, a background discovery task starts and the response shows `"discovering": true`. Poll the endpoint until `discovering` becomes `false` to get the finished working and failed sets. If a discovery task is already running, the call returns the current snapshot without starting another. Shared snapshots carry `setup: false` and `selected_model_ids: null`.
- **Persisted snapshot:** each successful discovery pass (with at least one working model) is saved to `DATA_DIR/catalog_snapshot.json`, tagged with the provider endpoint plus a hash of the API key (never the key itself). A restarted backend loads it immediately when the tag matches, so working models are available before re-probing finishes. A snapshot from a different provider/key is ignored.
- **Strict probe:** a model is `working` only when the probe reply contains visible non-whitespace text (`max_tokens: 64`); blank or reasoning-only replies, 429s and errors are `failed`. If every probe fails during a pass while a previous working set exists, the last known working models are kept and `note` explains it.
- **Empty catalog on ask:** `/api/ask` waits briefly for an in-flight or freshly started discovery before returning `409`.

Response `200`:

```json
{
  "provider": "api",
  "provider_label": "integrate.api.nvidia.com",
  "demo": false,
  "discovering": false,
  "last_tested": "2026-12-20T12:00:00.000000+00:00",
  "models": [
    {
      "id": "vendor/model-a",
      "name": "Model A",
      "owned_by": "vendor",
      "context": 128000,
      "free": true,
      "status": "working",
      "latency_ms": 412,
      "error": null
    },
    {
      "id": "vendor/model-b",
      "name": "Model B",
      "owned_by": "vendor",
      "context": 32000,
      "free": true,
      "status": "failed",
      "latency_ms": null,
      "error": "HTTP 503: service unavailable"
    }
  ],
  "summary": { "working": 1, "total": 2, "failed": 1 },
  "note": null,
  "setup": false,
  "selected_model_ids": null
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `provider` | string | `api` or `demo`. |
| `provider_label` | string | Display label for the active provider. |
| `demo` | boolean | Same meaning as in `/api/health`. |
| `discovering` | boolean | `true` while discovery/probing is running. |
| `last_tested` | ISO 8601 string or null | Last completed discovery attempt. `null` before the first live test or in demo mode. |
| `models` | array | Working models first, then failed models. Empty while the first live discovery is still running. |
| `models[].id` | string | Provider model ID, used in `/api/ask` as `model_ids`. |
| `models[].name` | string | Display name. Falls back to the ID when the provider gives none. |
| `models[].owned_by` | string | Provider owner or ID prefix; `"demo"` in demo mode. |
| `models[].context` | integer or null | Context length when the catalog exposes it. |
| `models[].free` | boolean | Whether the model was admitted as free. NVIDIA's catalog exposes no prices, so listed models are treated as free. |
| `models[].status` | `"working"` or `"failed"` | Result of the one-line probe. |
| `models[].latency_ms` | integer or null | Probe latency for working models; `null` for failed models and demo models. |
"models[].error" | string or null | Short failure reason for failed models; `null` otherwise. |
| `models[].provider_key_id` | string or null | Owning provider key id on a saved-setup runtime; `null` in shared/demo snapshots. |
| `models[].provider_label` | string or null | Owning provider label on a saved-setup runtime. |
| `models[].source_model_id` | string or null | The provider's original model id on a saved-setup runtime (before the `{key_id}::` namespace). |
| `providers` | array | Saved-setup runtime only: one entry per saved key with `key_id`, `provider_label`, `base_url`, `models_count` and `selected_count`. Empty for shared/demo snapshots. |
| `summary.total` | integer | `models.length`. |
| `summary.working` | integer | Count with `status: "working"`. |
| `summary.failed` | integer | Count with `status: "failed"`. |
| `note` | string or null | Actionable catalog message when nothing is working. `null` when at least one model is working. |
| `setup` | boolean | `true` when this snapshot belongs to the caller's saved setup runtime; `false` for the shared env/demo catalog. |
| `selected_model_ids` | array of strings or null | Saved namespaced model ids (`{key_id}::{source_model_id}`) for a setup runtime; `null` for shared env/demo snapshots (where the frontend treats every working model as selected). |

Possible shared live-mode `note` values when no model is working include:

- `<Provider> rejected the API key. Check the key in backend/.env and restart.`
- `<Provider> is rate limiting requests. Wait a minute and refresh.`
- `Could not list models from <Provider>: <detail>`
- `Every probe was rejected for authorization. Check the API key and restart the backend.`
- `No model passed the test. The provider may be busy; refresh in a few minutes.`
- `Every model check failed just now, so the last known working models are still shown. Refresh to retest.`
- `Model discovery failed. Check the backend log and try again.`

---

## `POST /api/discover`

Starts a forced discovery pass and returns the current snapshot without waiting for the pass to finish.

Query parameters:

| Name | Type | Default | Notes |
| --- | --- | --- | --- |
| `force` | boolean | `true` | When `false`, discovery is skipped if the catalog is still fresh. |

Behavior:

- With a valid Bearer token for an account with saved provider keys, discovery runs against every saved key, waits for the pass to finish, and updates each key's working models and selection. Removed models are dropped; if a key's saved selection has no survivors, every working model of that key is selected. If a key cannot be refreshed, its last working models and selection are retained and the response `note` says so. The returned snapshot includes `providers` with per-key counts.
- Demo mode ignores the request and returns the demo snapshot.
- Live mode for the shared catalog sets `discovering: true` in the returned snapshot and probes in the background. Poll `GET /api/models` until `discovering` is `false`.
- Calling it while shared discovery is already running does not start a second task.

Response `200`: a `CatalogSnapshot` with the same shape as `GET /api/models`.

```bash
curl -X POST "http://127.0.0.1:8000/api/discover?force=true"
```

---

## `POST /api/ask`

Runs one prompt through the selected working models in console order (a sequential relay) and streams Server-Sent Events. The first successful model drafts an answer; each later model receives the original question plus the current draft, checks it and returns a complete improved draft. The last successful draft is the final answer. Requires a Bearer token.

Request body:

```json
{
  "prompt": "Design a rate limiter for a public API.",
  "model_ids": ["vendor/model-a", "vendor/model-b"],
  "mode": "medium",
  "attachments": [
    { "id": "BRSg6AO8jZKY2Yjz", "name": "diagram.png", "content_type": "image/png", "size": 68 }
  ]
}
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `prompt` | string | yes | Up to 8,000 characters. Surrounding whitespace is stripped and the result must not be blank. |
| `model_ids` | array of strings or null | no | `null` or omitted uses the caller's saved setup selection when one exists, or every working model for shared env/demo users. Duplicates and empty strings are removed while preserving order. IDs that are not currently working are ignored. If every supplied (or saved) ID is stale, the request falls back to all working models instead of failing. |
| `mode` | `"basic"`, `"medium"`, or `"extreme"` | no | Defaults to `medium`. All modes relay the prompt through every selected model in order inside a per-model timeout and a total relay budget. `basic` gives each model a quick, concise pass (1,800 tokens / 35 s each, 150 s total, 12,000-char draft limit); `medium` asks for fuller reasoning and detail (2,600 / 50 s, 300 s, 16,000 chars); `extreme` asks every model for a deep verification pass over reasoning, edge cases and trade-offs (4,096 / 70 s, 600 s, 24,000 chars). |
| `attachments` | array of objects | no | Up to 4 references to files previously uploaded by the same account. Each needs an `id`; `name`, `content_type` and `size` are optional echoes. Unknown or foreign ids return HTTP 422. PDF text is extracted on the server (up to 20,000 characters) and added to the question passed to every relay step; PDF bytes are never sent to providers. Images, video and audio are sent to the relay models as multimodal content. |

Non-streaming error responses:

| Status | When | `detail` |
| --- | --- | --- |
| `401` | Missing or invalid Firebase token. | `Sign in to continue.` or `Your session has expired. Sign in again.` |
| `422` | Request body fails validation, or an attachment is missing or not owned by the caller. | FastAPI validation list, or an attachment message such as `One of the attached files is missing. Upload it again.` |
| `429` | Live mode and the account or global daily run cap is exhausted. | `Your daily quota is used up. Try again tomorrow.` or `The shared daily run budget is used up. Try again tomorrow.` Demo mode never returns this. |
| `409` | No working model exists in the caller's catalog (after waiting briefly for an in-flight discovery), or the caller's saved setup credentials cannot be decrypted. | `No working models yet. Re-test the models and try again.` or `Saved provider credentials could not be read. Open Setup and save them again.` |

A live-mode quota slot is consumed only after the selection and attachments pass validation and the stream is about to start.

### Streaming response

On success the response is `200` with:

```text
Content-Type: text/event-stream
Cache-Control: no-cache
X-Accel-Buffering: no
```

Each frame uses standard SSE syntax:

```text
event: port
data: {"id":"vendor/model-a","status":"running"}

```

Event types, in expected order:

| Event | Data fields | When |
| --- | --- | --- |
| `run` | `run_id`, `total`, `demo`, `provider`, `provider_label`, `mode`, `mode_label`, `attachments`, `models` | Always first. `models` is the resolved selection in relay order, each with `id`, `name`, `provider_key_id`, `provider_label` and `source_model_id` (provider fields are `null` in shared/demo runs). `attachments` echoes the public attachment metadata (including a PDF `note` when one exists). `run_id` is 12 lowercase hex characters. |
| `stage` | `stage`, `step`, `total`, `model_id`, `model_name`, `phase`, `label` | Before each relay step's `port` `running`. `stage` is always `"relay"`, `phase` is `"draft"` or `"improve"`, and `label` is human-readable progress text such as `Step 2 of 3: Model B is checking and improving the draft`. |
| `port` | `id`, `status`, plus optional `latency_ms`, `error` | One or more per selected model. Statuses: `running`, `done`, `error`, `timeout`, `skipped`. |
| `restart` | `reason`, `model_id`, `step`, `total`, optional `text` | Before a later model's first visible `delta` (clears the previous draft while the next model starts), and again if a model announces visible text and then fails or times out mid-stream. When `text` is present it is the previous complete draft to restore, so partial text from the failed step never becomes the answer. |
| `delta` | `text` | One or more answer chunks from the current relay step. Only the last successful step's stream remains as the final answer. |
| `done` | `run_id`, `latency_ms`, `total`, `passed`, `final_model`, `mode` | Terminal event for a completed run. `final_model` is the model that produced the last successful draft. |
| `fail` | `message` | Terminal event when no model produced a draft (or the relay stopped unexpectedly). |

#### `stage` events

`stage` is always `"relay"`. Each selected model gets one step, in console order, with `step` counting from 1 and `total` equal to the number of selected models.

| `phase` | Meaning |
| --- | --- |
| `draft` | No draft exists yet (first step, or earlier steps failed); this model is drafting the answer from the original question, extracted PDF text and any media. |
| `improve` | A previous draft exists; this model is checking it against the original question, making needed simple changes and returning a complete improved draft. |

#### `port` event details

| `status` | Extra fields | Meaning |
| --- | --- | --- |
| `running` | | This relay step sent its request to the model. |
| `done` | `latency_ms` | The model returned visible text; its draft becomes the current draft for the next step. Latency is measured from step start. |
| `error` | `error` | Provider error, empty/reasoning-only response, or refusal. `error` is capped at 160 characters. The previous draft is kept and the relay continues with the next model. |
| `timeout` | `error` | `timed out` for the per-model timeout, or `run time budget reached` when the total relay budget expired; remaining models are also marked `timeout` with `run time budget reached`. The previous draft is kept. |
| `skipped` | `error: "resting after repeated failures"` | Circuit breaker is open for this model, so no request was sent; the relay continues with the previous draft. |

#### `restart` event details

| Field | Type | Notes |
| --- | --- | --- |
| `reason` | string | Step label or failure note, e.g. `Step 2 of 3: Model B is checking and improving the draft` before an improving step begins streaming, or `<Model> stopped; kept the previous draft` after a mid-stream failure. |
| `model_id`, `step`, `total` | string, integer, integer | Identifies the relay step starting (or failing). |
| `text` | string, optional | Present only when a step that had announced visible text failed or timed out: the previous complete draft to restore. The frontend resets pending output and sets the answer to `data.text ?? ""`. |

#### `done` event details

| Field | Type | Notes |
| --- | --- | --- |
| `run_id` | string | Matches the `run` event. |
| `latency_ms` | integer | Wall-clock time from stream start through the end of the last successful relay step. |
| `total` | integer | Number of selected models in the relay. |
| `passed` | integer | Number of steps that produced a valid draft. |
| `final_model` | string or null | Model ID of the last successful draft (always present when `done` is emitted). |
| `mode` | string | Mode used for the run. |

#### `fail` event details

| `message` | Cause |
| --- | --- |
| `No model returned an answer. Check the provider key or try again.` | Every selected model failed, timed out, or was skipped by the breaker. No `port` `done` events occurred. |
| `No model could read the attached files or answer right now. The upstream provider may be temporarily unavailable or rate-limited — try again shortly or send text only.` | Same as above when the request included attachments. |
| `The relay stopped before finishing. Try again.` | A provider error escaped the relay loop unexpectedly. |
| `The run stopped unexpectedly. Try again.` | An unexpected server-side error occurred. Details are written to the backend log, not the stream. |

#### Event sequence example

Normal run with three selected ports in demo mode. A `restart` clears the previous draft as each improving model starts, and only the last model's stream remains:

```text
event: run
data: {"run_id":"a1b2c3d4e5f6","total":3,"demo":true,"provider":"demo","provider_label":"Demo mode","mode":"medium","mode_label":"Medium","attachments":[],"models":[{"id":"demo/model-01","name":"Demo Model 01","provider_key_id":null,"provider_label":null,"source_model_id":null},{"id":"demo/model-02","name":"Demo Model 02","provider_key_id":null,"provider_label":null,"source_model_id":null},{"id":"demo/model-03","name":"Demo Model 03","provider_key_id":null,"provider_label":null,"source_model_id":null}]}

event: stage
data: {"stage":"relay","step":1,"total":3,"model_id":"demo/model-01","model_name":"Demo Model 01","phase":"draft","label":"Step 1 of 3: Demo Model 01 is drafting the answer"}

event: port
data: {"id":"demo/model-01","status":"running"}

event: delta
data: {"text":"# Demo answer"}

event: port
data: {"id":"demo/model-01","status":"done","latency_ms":343}

event: stage
data: {"stage":"relay","step":2,"total":3,"model_id":"demo/model-02","model_name":"Demo Model 02","phase":"improve","label":"Step 2 of 3: Demo Model 02 is checking and improving the draft"}

event: port
data: {"id":"demo/model-02","status":"running"}

event: restart
data: {"reason":"Step 2 of 3: Demo Model 02 is checking and improving the draft","model_id":"demo/model-02","step":2,"total":3}

event: delta
data: {"text":"# Demo answer"}

event: port
data: {"id":"demo/model-02","status":"done","latency_ms":498}

event: stage
data: {"stage":"relay","step":3,"total":3,"model_id":"demo/model-03","model_name":"Demo Model 03","phase":"improve","label":"Step 3 of 3: Demo Model 03 is checking and improving the draft"}

event: port
data: {"id":"demo/model-03","status":"running"}

event: restart
data: {"reason":"Step 3 of 3: Demo Model 03 is checking and improving the draft","model_id":"demo/model-03","step":3,"total":3}

event: delta
data: {"text":"# Demo answer"}

event: delta
data: {"text":"\n\n**Demo mode is on.** ..."}

event: port
data: {"id":"demo/model-03","status":"done","latency_ms":638}

event: done
data: {"run_id":"a1b2c3d4e5f6","latency_ms":1840,"total":3,"passed":3,"final_model":"demo/model-03","mode":"medium"}
```

A middle model fails after announcing partial text; the previous draft is restored and the next model continues:

```text
event: stage
data: {"stage":"relay","step":2,"total":3,"model_id":"vendor/model-b","model_name":"Model B","phase":"improve","label":"Step 2 of 3: Model B is checking and improving the draft"}

event: port
data: {"id":"vendor/model-b","status":"running"}

event: restart
data: {"reason":"Step 2 of 3: Model B is checking and improving the draft","model_id":"vendor/model-b","step":2,"total":3}

event: delta
data: {"text":"Partial draft from Model B..."}

event: restart
data: {"reason":"Model B stopped; kept the previous draft","model_id":"vendor/model-b","step":2,"total":3,"text":"Complete draft from Model A"}

event: port
data: {"id":"vendor/model-b","status":"error","error":"connection dropped"}

event: stage
data: {"stage":"relay","step":3,"total":3,"model_id":"vendor/model-c","model_name":"Model C","phase":"improve","label":"Step 3 of 3: Model C is checking and improving the draft"}

event: port
data: {"id":"vendor/model-c","status":"running"}

event: restart
data: {"reason":"Step 3 of 3: Model C is checking and improving the draft","model_id":"vendor/model-c","step":3,"total":3}

event: delta
data: {"text":"Complete improved answer from Model C..."}

event: port
data: {"id":"vendor/model-c","status":"done","latency_ms":712}

event: done
data: {"run_id":"a1b2c3d4e5f6","latency_ms":2210,"total":3,"passed":2,"final_model":"vendor/model-c","mode":"medium"}
```

All models fail:

```text
event: run
data: {"run_id":"...","total":2,...}

event: port
data: {"id":"vendor/model-a","status":"running"}

event: port
data: {"id":"vendor/model-a","status":"error","error":"HTTP 503: upstream unavailable"}

event: port
data: {"id":"vendor/model-b","status":"running"}

event: port
data: {"id":"vendor/model-b","status":"timeout","error":"timed out"}

event: fail
data: {"message":"No model returned an answer. Check the provider key or try again."}
```

Models take turns sequentially inside the per-model timeout and total relay budget. A model that fails, times out, refuses, returns no visible text, or is skipped by the circuit breaker never stops the run: its port reports the problem, the previous draft is kept, and the next model tries. Three consecutive failures rest a model for 60 seconds. If no step produces a draft, the run emits `fail` with `No model returned an answer. Check the provider key or try again.` (or the attachments-specific message when files were attached).

### Cancellation

Closing the connection cancels the producer task and any relay step still in flight. Stopped runs are not completed and the frontend does not save them to history.

```bash
curl -N -X POST http://127.0.0.1:8000/api/ask \
  -H "Authorization: Bearer $FIREBASE_ID_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{"prompt":"Design a rate limiter for a public API.","model_ids":null,"mode":"medium"}'
```

Use `-N` so curl does not buffer the stream.

---

## Account endpoints

These endpoints are always scoped to the uid from the verified token. They never contain a password field.

### `GET /api/me/profile`

Returns the caller's profile, creating it from the token's display name or email local part on first access.

```json
{
  "uid": "firebase-uid",
  "email": "user@example.com",
  "firstName": "Asha",
  "lastName": "Rao",
  "createdAt": 1790000000000,
  "lastLoginAt": 1790000000000
}
```

### `PUT /api/me/profile`

Request body:

```json
{ "firstName": "Asha", "lastName": "Rao" }
```

`firstName` and `lastName` are required, 1–60 characters each after whitespace cleanup. The email is taken from the verified token; any `email` in the body is ignored. Returns the updated profile.

### `GET /api/threads`

Returns the caller's saved runs, newest first, capped at the 100 newest per account.

```json
{ "threads": [ { "id": "a1b2c3d4e5f6", "prompt": "...", "answer": "...", "createdAt": 1790000000000, "mode": "medium" } ] }
```

### `PUT /api/threads/{thread_id}`

Saves or updates one run. The body must include `id` equal to the path `thread_id`.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | 6–64 characters, letters, digits, `_` or `-`. Must match the path. |
| `prompt` | string | yes | 1–8,000 characters, not blank. |
| `answer` | string | no | Up to 120,000 characters. |
| `createdAt` | integer | yes | Epoch milliseconds. |
| `mode` | `"basic"`, `"medium"`, `"extreme"` | no | Defaults to `medium`. |
| `latencyMs` | integer | no | Defaults to `0`. |
| `demo` | boolean | no | Defaults to `false`. |

Additional fields (`models`, `ports`, `finalModel`, `passed`, `total`, `provider`, `providerLabel`, `attachments`) are stored verbatim. Legacy fields (`synthesis`, `editorModel`, `candidates`, `used`, `fallback`) are also accepted and stored. Saving also ensures the caller has a profile row. Only the newest 100 runs per account are kept.

Responses: `200 { "ok": true, "thread": { ... } }`; `422` when the id does not match or validation fails; `409` when the run id already belongs to another account.

### `DELETE /api/threads/{thread_id}`

Returns `{ "deleted": true }` when a row was removed, otherwise `{ "deleted": false }`. Another account's run is never affected.

### `DELETE /api/threads`

Deletes every saved run for the caller and returns `{ "deleted": <count> }`.

---

## Upload endpoints

### `POST /api/uploads`

Request body:

```json
{ "filename": "report.pdf", "data_url": "data:application/pdf;base64,JVBERi0xLjQK..." }
```

The server decodes the base64 data URL, checks the magic bytes, and accepts PNG, JPEG, WebP, PDF, MP4, WebM, MP3, WAV, OGG, and M4A up to `MAX_UPLOAD_BYTES` (12 MB). The declared MIME type in the data URL is only used to distinguish audio-only MP4/WebM from video. Files are written to `DATA_DIR/uploads/{uid}/{upload_id}.{ext}`. Uploads are sent as JSON, so a 12 MB file is roughly 16 MB on the wire and should go directly to the backend rather than through a static-host API proxy.

Response `200`:

```json
{ "id": "BRSg6AO8jZKY2Yjz", "name": "diagram.png", "content_type": "image/png", "size": 68 }
```

| Status | When | `detail` |
| --- | --- | --- |
| `413` | File exceeds `MAX_UPLOAD_BYTES`. | `Each file must be 12 MB or smaller.` (uses the configured value). |
| `415` | Magic bytes are not an accepted image, PDF, video, or audio format. | `Only PNG, JPEG, WebP images, PDF documents, MP4/WebM video, and MP3/WAV/OGG/M4A audio are supported.` |
| `422` | Body validation fails, the data URL cannot be decoded, or the file is empty. | Validation list or a decode message. |

### `GET /api/uploads/{upload_id}`

Returns the uploaded file with its detected `Content-Type` and `Cache-Control: private, max-age=3600`. Only the owner can read it; any other account or unknown id gets `404 { "detail": "File not found." }`.

---

## Setup endpoints

These routes manage the caller's own OpenAI-compatible providers and always require a Bearer token. An account can save any number of provider keys; each key is encrypted on the server before it reaches SQLite, is never returned by any response, and cannot be read back by admin routes. Accounts without a saved provider keep using the shared env/demo provider. Legacy single-provider `user_setups` rows are migrated into the `provider_keys` table once at startup, and the old single-key response fields remain on `GET /api/setup` for older clients.

Shared rules for `base_url` and `api_key` (`POST /api/setup/test`, `PUT /api/setup`):

- `api_key` is 1–4,096 characters after trimming, with no control characters.
- `base_url` is 1–512 characters with no control characters, uses `http://` or `https://`, has a host name, and includes no username, password, or fragment. Trailing slashes are removed.
- Blocked hosts: `metadata.google.internal`, `metadata.google`, `metadata`, `instance-data`; link-local, unspecified, and multicast IP literals (including IPv4-mapped IPv6 addresses).
- Testing calls the provider's model list and strictly probes candidates (same visible-text probe as the shared catalog), returning only working models. Results are cached in memory per account + address + key for 15 minutes.
- Error `detail` values include: `Enter the provider API key.`, `The API key is too long.`, `The API key contains invalid characters.`, `Enter the provider API address.`, `The API address is too long.`, `The API address contains invalid characters.`, `Enter a valid API address.`, `The API address must start with http:// or https://.`, `Remove the username or password from the API address.`, `Remove the fragment from the API address.`, `Enter a valid API address with a host name.`, `That API address is not allowed.`, `The provider listed no chat models for this key.`, `<Label> rejected the API key. Check the key and try again.`, `Every model was rejected for authorization. Check the API key and try again.`, `No model passed the test. The provider may be busy; try again in a few minutes.`, `<Label> is rate limiting requests. Wait a moment and try again.`, `<Label> is having trouble right now. Try again in a moment.`, and `Could not reach <Label> or list its models. Check the API address and try again.`

### `GET /api/setup`

Returns every saved provider key for the caller. When nothing is saved:

```json
{
  "configured": false,
  "providers": [],
  "base_url": null,
  "provider_label": null,
  "models": [],
  "selected_model_ids": [],
  "updated_at": null
}
```

When keys are saved:

```json
{
  "configured": true,
  "providers": [
    {
      "key_id": "keyalice01",
      "provider_label": "alice.example",
      "base_url": "https://alice.example/v1",
      "models": [
        { "id": "a/one", "name": "Alpha One", "owned_by": "alice", "free": true, "status": "working", "latency_ms": 412, "error": null }
      ],
      "selected_model_ids": ["a/one"],
      "updated_at": 1790000000000
    },
    {
      "key_id": "keybob0001",
      "provider_label": "bob.example",
      "base_url": "https://bob.example/v1",
      "models": [
        { "id": "b/one", "name": "Beta One", "owned_by": "bob", "free": true, "status": "working", "latency_ms": 512, "error": null }
      ],
      "selected_model_ids": ["b/one"],
      "updated_at": 1790000000000
    }
  ],
  "base_url": "https://alice.example/v1",
  "provider_label": "alice.example",
  "models": [{ "id": "a/one", "name": "Alpha One", "owned_by": "alice", "free": true, "status": "working", "latency_ms": 412, "error": null }],
  "selected_model_ids": ["a/one"],
  "updated_at": 1790000000000
}
```

| Field | Type | Notes |
| --- | --- | --- |
| `configured` | boolean | `true` when the caller has at least one saved key. |
| `providers` | array | Every saved key in creation order. `models` use source ids and `selected_model_ids` are source ids for that key; no key material is included. |
| `base_url`, `provider_label`, `models`, `selected_model_ids`, `updated_at` | | Legacy first-provider fields kept for older clients; `providers` is authoritative. |

### `POST /api/setup/test`

Always probes the provider from scratch. It never writes a saved setup: a TEST starts a fresh list-and-probe pass so models that appeared or disappeared since the last test are reflected, and the saved setup (including other keys) is untouched. The API key is never returned.

Two request shapes are accepted:

```json
{ "base_url": "https://alice.example/v1", "api_key": "alice-key" }
```

to test a new or changed key, or:

```json
{ "key_id": "keyalice01" }
```

to re-test a saved key server-side without the browser ever seeing its ciphertext. Sending both shapes is rejected with `422`, an unknown `key_id` returns `404`, and sending neither returns `422`.

Response `200` (the `key_id` field echoes the saved key when that form was used, otherwise it is `""`):

```json
{
  "key_id": "keyalice01",
  "base_url": "https://alice.example/v1",
  "provider_label": "alice.example",
  "models": [
    {
      "id": "a/one",
      "name": "Alpha One",
      "owned_by": "alice",
      "context": 128000,
      "free": true,
      "status": "working",
      "latency_ms": 412,
      "error": null
    }
  ]
}
```

Error responses: `401` missing/invalid token; `404` unknown saved key id; `422` validation, both/neither target shape, or no working model passed the probe; `400` the provider rejected the key or every model was rejected for authorization; `502` the provider was unreachable, rate limited, or returned a server error.

### `PUT /api/setup`

Replaces the account's full provider list. This is the only save endpoint that can add, replace, or remove keys. Each entry needs `key_id` (6–64 URL-safe characters), `base_url`, and 1–400 `model_ids` (source ids for that key). Include `api_key` only for a new key or when the key should be replaced; an entry without `api_key` must match an existing `key_id` and updates that key's models/selection without resending the secret. Entries with `api_key` are re-tested (reusing that exact target's fresh TEST cache when it is still valid, 15-minute TTL) and re-encrypted; every save retires cached runtimes.

Request body:

```json
{
  "providers": [
    {
      "key_id": "keyalice01",
      "base_url": "https://alice.example/v1",
      "api_key": "alice-key",
      "model_ids": ["a/one", "a/two"]
    },
    {
      "key_id": "keybob0001",
      "base_url": "https://bob.example/v1",
      "model_ids": ["b/one"]
    }
  ]
}
```

`providers` is required and must contain 1–50 entries with unique `key_id`s. Only submitted model ids present in the freshly tested working set are kept; if none survive for an entry, the request fails with `422 Select at least one working model before saving.` An omitted key id that is not saved also fails with `422`. Response `200` is the full saved `SetupView` (same shape as `GET /api/setup` with `configured: true` and `providers` authoritative); no key or ciphertext is echoed.

The legacy single-provider body (`base_url`, `api_key`, `model_ids`, no `providers`) is still accepted and saves one provider. Additional errors: `422` for an empty provider array, duplicate ids, or invalid entries; `500 The provider could not be saved right now.` if encryption fails.

### `PUT /api/setup/selection`

Updates saved selections without touching any key. The multi-key form accepts one entry per provider:

```json
{
  "providers": [
    { "key_id": "keyalice01", "model_ids": ["a/one"] },
    { "key_id": "keybob0001", "model_ids": ["b/one", "b/two"] }
  ]
}
```

Each `key_id` must exist and at least one submitted id must still be a working model for that key; entries are validated independently and the whole request is rejected if any selection is empty. The legacy `{ "model_ids": ["vendor/model-a"] }` form updates the first provider only.

Response `200` is the updated `SetupView`.

| Status | When | `detail` |
| --- | --- | --- |
| `401` | Missing or invalid token. | Standard auth messages. |
| `404` | The caller has no saved provider key. | `Connect a provider first, then choose its models.` |
| `422` | A key id is unknown, a selection has no valid model, or validation fails. | `Select at least one working model before saving.` or the validation list. |

---

## Admin endpoints

These routes live under `/api/admin`, are hidden from the OpenAPI schema, and require a verified token matching `ADMIN_EMAIL` or `ADMIN_UID`. Any other signed-in account receives `403 { "detail": "Admin access only." }`; an unauthenticated request receives `401`.

### `GET /api/admin/overview`

Response `200`:

```json
{
  "stats": {
    "totalUsers": 12,
    "totalChats": 48,
    "activeToday": 3,
    "chatsToday": 9,
    "avgLatencyMs": 5420,
    "savedSetups": 5
  },
  "users": [
    {
      "uid": "firebase-uid",
      "email": "user@example.com",
      "firstName": "Asha",
      "lastName": "Rao",
      "createdAt": 1790000000000,
      "lastLoginAt": 1790000000000,
      "chatCount": 4,
      "lastChatAt": 1790000000000,
      "setup": {
        "configured": true,
        "providerLabel": "integrate.api.nvidia.com",
        "baseUrl": "https://integrate.api.nvidia.com/v1",
        "modelsCount": 6,
        "selectedCount": 2,
        "selectedModels": ["vendor/model-a", "vendor/model-b"],
        "updatedAt": 1790000000000
      }
    },
    {
      "uid": "another-uid",
      "email": "second@example.com",
      "firstName": "Ravi",
      "lastName": "Kumar",
      "createdAt": 1790000000000,
      "lastLoginAt": 1790000000000,
      "chatCount": 0,
      "lastChatAt": null,
      "setup": { "configured": false }
    }
  ],
  "recentChats": [
    {
      "id": "a1b2c3d4e5f6",
      "uid": "firebase-uid",
      "userEmail": "user@example.com",
      "userName": "Asha Rao",
      "prompt": "Design a rate limiter for a public API.",
      "createdAt": 1790000000000,
      "mode": "medium",
      "latencyMs": 5420,
      "demo": false,
      "modelsCount": 5,
      "answered": 5,
      "attachmentsCount": 0,
      "editorModel": "vendor/model-a",
      "finalModel": "vendor/model-a"
    }
  ],
  "generatedAt": 1790000000000,
  "provider": {
    "label": "integrate.api.nvidia.com",
    "kind": "api",
    "demo": false,
    "workingModels": 5
  }
}
```

`recentChats` is capped at the 80 newest runs. No password or password hash is ever included. `answered` counts ports with `done` status; `finalModel` is the run's saved final model (falling back to legacy `editorModel` when present). `stats.savedSetups` counts accounts with a saved setup, and each `users[].setup` carries only non-secret metadata (`selectedModels` is capped at 12 IDs); no provider API key, ciphertext or encryption key appears anywhere in the response.

### `GET /api/admin/chats/{thread_id}`

Returns the full stored thread payload plus `uid`, `userEmail`, and `userName`. Unknown ids return `404 { "detail": "Chat not found." }`.

---

## Frontend decoding notes

- The browser sends `POST /api/ask` with `fetch()` and reads `response.body` with `getReader()` and `TextDecoder`, not `EventSource`.
- SSE frames may arrive split across chunks or combined in one chunk. The decoder in `frontend/src/lib/sse.js` buffers until a blank line, joins multiple `data:` lines with `\n`, ignores comment lines starting with `:`, and handles both `\n` and `\r\n` endings.
- Unknown event types are ignored by the run reducer.
- `restart` resets pending buffers and sets `answer` to `data.text ?? ""`; `stage` and `port` drive the relay step and per-model lane states; `done` stores `final_model`, `passed`, `total`, and latency.
- A `fail` event moves the run to the `error` phase; a `done` event moves it to the `done` phase and triggers history persistence to `PUT /api/threads/{id}`.
