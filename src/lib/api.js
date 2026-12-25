import { createSseDecoder } from "./sse.js";

async function readError(res) {
  let detail = `Request failed (${res.status}).`;
  try {
    const body = await res.json();
    if (typeof body?.detail === "string" && body.detail.trim()) detail = body.detail;
    else if (typeof body?.message === "string" && body.message.trim()) detail = body.message;
    else if (Array.isArray(body?.detail) && body.detail.length > 0) {
      // Pydantic validation errors: keep the field path so the user sees e.g.
      // "base_url: Field required" instead of a bare "Field required".
      detail = body.detail
        .map((item) => {
          const loc = (Array.isArray(item?.loc) ? item.loc : []).filter((part) => part !== "body").join(".");
          const msg = item?.msg || "Invalid value";
          return loc ? `${loc}: ${msg}` : msg;
        })
        .join("; ");
    }
  } catch {
    /* keep the status message */
  }
  return detail;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

function networkError(err) {
  if (err?.name === "AbortError") return err;
  if (!API_BASE) {
    return new Error("Could not reach the backend. Is it running on port 8000?");
  }
  return new Error(
    `Could not reach the API at ${API_BASE}. Check VITE_API_BASE_URL, your connection, and CORS_ORIGINS on the backend.`,
  );
}

export async function apiRequest(path, { method = "GET", token, body, signal } = {}) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok) {
    const error = new Error(await readError(res));
    error.status = res.status;
    throw error;
  }
  return res.json();
}

export async function fetchModels(token) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/models`, { headers });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function discoverModels(force = true, token) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/discover?force=${force ? "true" : "false"}`, {
    method: "POST",
    headers,
  });
  if (!res.ok) throw new Error(await readError(res));
  return res.json();
}

export async function streamAsk({
  prompt,
  modelIds,
  mode = "medium",
  attachments = [],
  token,
  signal,
  onEvent,
}) {
  const headers = { "Content-Type": "application/json", Accept: "text/event-stream" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`${API_BASE}/api/ask`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        prompt,
        model_ids: modelIds ?? null,
        mode,
        attachments: (attachments || []).map(({ id, name, content_type, size }) => ({
          id,
          name: name || "",
          content_type: content_type || "",
          size: size || 0,
        })),
      }),
      signal,
    });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok) {
    const error = new Error(await readError(res));
    error.status = res.status;
    throw error;
  }
  if (!res.body) throw new Error("This browser cannot read streamed responses.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const sse = createSseDecoder();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    for (const evt of sse.push(decoder.decode(value, { stream: true }))) onEvent(evt.event, evt.data);
  }
  const tail = decoder.decode();
  if (tail) for (const evt of sse.push(tail)) onEvent(evt.event, evt.data);
  for (const evt of sse.flush()) onEvent(evt.event, evt.data);
}
