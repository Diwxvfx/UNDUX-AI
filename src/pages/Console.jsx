import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { AccountBar } from "../components/AccountBar.jsx";
import { ArrowRightIcon, GearIcon, ImageIcon, PlusIcon, RefreshIcon, StopIcon, TrashIcon, XIcon } from "../components/Icons.jsx";
import { ModelPicker } from "../components/ModelPicker.jsx";
import { RunView } from "../components/RunView.jsx";
import {
  clearThreads as clearCloudThreads,
  deleteThread as deleteCloudThread,
  fetchThreads,
  saveThread as saveCloudThread,
  uploadImage,
} from "../lib/cloud.js";
import {
  ACCEPTED_MEDIA_ACCEPT,
  fileToDataUrl,
  formatBytes,
  isImageMime,
  MAX_IMAGES,
  validateMediaFile,
} from "../lib/files.js";
import { formatClock, oneLine, prefersReducedMotion } from "../lib/format.js";
import { DEFAULT_MODE, MODES, modeDetail, modeLabel } from "../lib/modes.js";
import { Link } from "../lib/router.jsx";
import { useCatalog } from "../lib/useCatalog.js";
import { useRunStream } from "../lib/useRunStream.js";

const MAX_PROMPT = 8000;
const STARTERS = [
  "Design a rate limiter for a public API.",
  "Explain database indexes to a junior developer.",
  "What should a small team check before trusting a new dependency?",
];

function initialPrompt() {
  try {
    const value = new URLSearchParams(window.location.search).get("prompt") || "";
    return value.slice(0, MAX_PROMPT);
  } catch {
    return "";
  }
}

function matchesFilter(model, query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return `${model.id} ${model.name || ""}`.toLowerCase().includes(needle);
}

function publicAttachments(list) {
  return (Array.isArray(list) ? list : [])
    .filter((item) => item && item.id)
    .map((item) => ({
      id: item.id,
      name: item.name || "",
      content_type: item.content_type || "",
      size: Number(item.size) || 0,
    }));
}

function countPassed(ports, models = []) {
  const map = ports && typeof ports === "object" ? ports : {};
  const ids = models.map((model) => model.id);
  const source = ids.length ? ids : Object.keys(map);
  return source.filter((id) => map[id]?.status === "done").length;
}

function threadPassed(thread) {
  if (Number.isFinite(thread?.passed)) return thread.passed;
  const count = countPassed(thread?.ports, Array.isArray(thread?.models) ? thread.models : []);
  if (count > 0) return count;
  return Number.isFinite(thread?.used) ? thread.used : 0;
}

function threadTotal(thread) {
  if (Number.isFinite(thread?.total)) return thread.total;
  if (Array.isArray(thread?.models)) return thread.models.length;
  return 0;
}

function buildThread(run) {
  const done = run.done || {};
  const models = (run.models || []).map((m) => ({ id: m.id, name: m.name || m.id }));
  const ports = run.ports || {};
  const passed = done.passed ?? countPassed(ports, models);
  return {
    id: done.run_id || run.runId,
    prompt: run.prompt,
    createdAt: Date.now(),
    answer: run.answer,
    models,
    ports,
    finalModel: done.final_model ?? done.editor_model ?? null,
    passed,
    total: done.total ?? models.length,
    latencyMs: done.latency_ms ?? 0,
    demo: Boolean(run.demo),
    provider: run.provider ?? null,
    providerLabel: run.providerLabel ?? "",
    mode: run.mode || DEFAULT_MODE,
    attachments: publicAttachments(run.attachments),
  };
}

function threadToRun(thread) {
  const models = Array.isArray(thread.models) ? thread.models : [];
  const ports = thread.ports && typeof thread.ports === "object" ? thread.ports : {};
  const finalModel = thread.finalModel ?? thread.synthesis?.editor_model ?? thread.editorModel ?? null;
  return {
    phase: "done",
    runId: thread.id,
    prompt: thread.prompt || "",
    models,
    ports,
    answer: thread.answer || "",
    done: {
      run_id: thread.id,
      latency_ms: thread.latencyMs ?? 0,
      total: threadTotal(thread),
      passed: threadPassed(thread),
      final_model: finalModel,
      mode: thread.mode || DEFAULT_MODE,
    },
    error: null,
    demo: Boolean(thread.demo),
    provider: thread.provider ?? null,
    providerLabel: thread.providerLabel ?? "",
    mode: thread.mode || DEFAULT_MODE,
    attachments: Array.isArray(thread.attachments) ? thread.attachments : [],
    stage: null,
  };
}

function EmptyRun({ onPick }) {
  return (
    <div className="empty-run">
      <h2 className="empty-title">Ask once. Let the relay work.</h2>
      <p className="empty-text">
        Pick a mode, write a prompt above and attach PDFs, images, video or audio when it helps. Every ticked
        model takes a turn in order: the first drafts an answer, each next model checks and improves it, and the
        last successful draft is your final answer. Start with one of these if you want to watch the desk move:
      </p>
      <ul className="prompt-list">
        {STARTERS.map((starter) => (
          <li key={starter}>
            <button type="button" className="prompt-chip" onClick={() => onPick(starter)}>
              {starter}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Console({ account }) {
  const { snapshot, working, failed, error, busy, refresh, reload } = useCatalog();
  const { run, start, stop, reset } = useRunStream();

  const [selected, setSelected] = useState(null); // null means every working port is ticked
  const [filter, setFilter] = useState("");
  const [prompt, setPrompt] = useState(initialPrompt);
  const [mode, setMode] = useState(DEFAULT_MODE);
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [attachError, setAttachError] = useState("");
  const [threads, setThreads] = useState([]);
  const [threadsState, setThreadsState] = useState("loading");
  const [historyError, setHistoryError] = useState("");
  const [historyReload, setHistoryReload] = useState(0);
  const [viewed, setViewed] = useState(null);
  const [showGear, setShowGear] = useState(false);

  const textareaRef = useRef(null);
  const runRef = useRef(null);
  const fileInputRef = useRef(null);
  const savedIds = useRef(new Set());
  const seededRef = useRef("");

  const uid = account?.user?.uid || "";

  useEffect(() => {
    // The landing sample passes its prompt as ?prompt=; keep the address clean once it is read.
    if (window.location.search) window.history.replaceState({}, "", window.location.pathname + window.location.hash);
  }, []);

  // Saved runs live on the server, scoped to the signed-in account.
  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    setThreadsState("loading");
    setHistoryError("");
    fetchThreads()
      .then((list) => {
        if (cancelled) return;
        const clean = Array.isArray(list) ? list : [];
        setThreads(clean);
        savedIds.current = new Set(clean.map((thread) => thread.id));
        setThreadsState("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setThreadsState("error");
        setHistoryError(
          err?.status === 401
            ? "Your session expired. Sign in again to load saved runs."
            : err?.message || "Could not load saved runs from the server.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [uid, historyReload]);

  // Account setups start from the selection saved on the server; env/demo users keep "all ticked".
  // Layout effect so the saved ticks replace the initial "all" default before the first paint.
  useLayoutEffect(() => {
    if (!snapshot) return;
    const key = `${uid}:${snapshot.setup ? "setup" : "shared"}`;
    if (seededRef.current === key) return;
    seededRef.current = key;
    if (!snapshot.setup) {
      setSelected(null);
      return;
    }
    const live = new Set(working.map((model) => model.id));
    const savedSelection = Array.isArray(snapshot.selected_model_ids) ? snapshot.selected_model_ids : [];
    setSelected(new Set(savedSelection.filter((id) => live.has(id))));
  }, [snapshot, working, uid]);

  // Drop ticks for ports that disappeared after a re-test.
  useEffect(() => {
    if (!snapshot?.setup) return;
    setSelected((previous) => {
      if (previous === null) return previous;
      const live = new Set(working.map((model) => model.id));
      let changed = false;
      const next = new Set();
      for (const id of previous) {
        if (live.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : previous;
    });
  }, [snapshot, working]);

  const effectiveIds = useMemo(() => {
    if (selected === null) return working.map((m) => m.id);
    return working.filter((m) => selected.has(m.id)).map((m) => m.id);
  }, [selected, working]);
  const selectedCount = effectiveIds.length;
  const isRunning = run.phase === "running";
  const hasLiveRun = run.phase !== "idle";
  const visible = useMemo(() => working.filter((m) => matchesFilter(m, filter)), [working, filter]);

  // Bring the run view into view when a run starts, unless it is already on screen.
  useEffect(() => {
    if (run.phase !== "running") return undefined;
    const frame = requestAnimationFrame(() => {
      const el = runRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.top < 64 || rect.top > window.innerHeight - 180) {
        el.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [run.phase]);

  // Save each finished run to the account once per run id.
  useEffect(() => {
    if (run.phase !== "done" || !run.done?.run_id) return;
    const id = run.done.run_id;
    if (savedIds.current.has(id)) return;
    savedIds.current.add(id);
    const thread = buildThread(run);
    setThreads((current) => [thread, ...current.filter((item) => item.id !== thread.id)]);
    saveCloudThread(thread).catch((err) => {
      savedIds.current.delete(id);
      setThreads((current) => current.filter((item) => item.id !== id));
      setHistoryError(
        err?.status === 401
          ? "The run finished, but your session expired so it was not saved."
          : err?.message || "The run finished, but it could not be saved to your account.",
      );
    });
  }, [run]);

  function togglePort(id) {
    setSelected((previous) => {
      const next = previous === null ? new Set(working.map((m) => m.id)) : new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setAttachError("");
    setUploading(true);
    const added = [];
    const errors = [];
    for (const file of files) {
      const invalid = validateMediaFile(file, attachments.length + added.length);
      if (invalid) {
        errors.push(`${file.name || "file"}: ${invalid}`);
        continue;
      }
      try {
        const dataUrl = await fileToDataUrl(file);
        const meta = await uploadImage({ filename: file.name, dataUrl });
        added.push({
          id: meta.id,
          name: meta.name,
          content_type: meta.content_type,
          size: meta.size,
          preview: isImageMime(meta.content_type) ? dataUrl : null,
        });
      } catch (err) {
        errors.push(`${file.name || "file"}: ${err?.message || "upload failed"}`);
      }
    }
    if (added.length) setAttachments((previous) => [...previous, ...added].slice(0, MAX_IMAGES));
    if (errors.length) setAttachError(Array.from(new Set(errors)).join(" "));
    setUploading(false);
  }

  function removeAttachment(id) {
    setAttachments((previous) => previous.filter((item) => item.id !== id));
    setAttachError("");
  }

  function handleRun() {
    const text = prompt.trim();
    if (!text || isRunning || uploading || selectedCount === 0 || working.length === 0) return;
    // Saved-setup users always send their explicit ticks; null would ask the backend for the saved default.
    const ids = selected === null && !snapshot?.setup ? null : effectiveIds;
    const refs = publicAttachments(attachments);
    const models = working
      .filter((m) => ids === null || ids.includes(m.id))
      .map((m) => ({ id: m.id, name: m.name || m.id }));
    setViewed(null);
    setAttachError("");
    start({ prompt: text, modelIds: ids, models, mode, attachments: refs });
    setAttachments([]);
  }

  function handleRetry() {
    if (!run.prompt || isRunning) return;
    const liveIds = new Set(working.map((m) => m.id));
    const ids = (run.models || []).map((m) => m.id).filter((id) => liveIds.has(id));
    if (ids.length === 0) {
      refresh();
      return;
    }
    setViewed(null);
    start({
      prompt: run.prompt,
      modelIds: ids,
      models: run.models.filter((m) => ids.includes(m.id)),
      mode: run.mode || DEFAULT_MODE,
      attachments: publicAttachments(run.attachments),
    });
  }

  function openThread(thread) {
    if (isRunning) return;
    setViewed(thread);
    setPrompt(thread.prompt || "");
    if (window.matchMedia?.("(max-width: 64rem)").matches) {
      requestAnimationFrame(() => {
        runRef.current?.scrollIntoView({
          block: "start",
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
      });
    }
  }

  function handleDeleteThread(id) {
    const previous = threads;
    setThreads((current) => current.filter((thread) => thread.id !== id));
    setViewed((current) => (current?.id === id ? null : current));
    setHistoryError("");
    deleteCloudThread(id).catch((err) => {
      setThreads(previous);
      setHistoryError(err?.message || "Could not delete that run from your account.");
    });
  }

  function handleClearAll() {
    const previous = threads;
    setThreads([]);
    setViewed(null);
    setHistoryError("");
    clearCloudThreads().catch((err) => {
      setThreads(previous);
      setHistoryError(err?.message || "Could not clear saved runs from your account.");
    });
  }

  function pickStarter(starter) {
    setPrompt(starter);
    setViewed(null);
    textareaRef.current?.focus();
  }

  function handleNewChat() {
    reset();
    setViewed(null);
    setPrompt("");
    setAttachments([]);
    setAttachError("");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  const shownRun = viewed ? threadToRun(viewed) : hasLiveRun ? run : null;

  let modeStatus = "connecting";
  if (snapshot) modeStatus = snapshot.demo ? "demo mode, simulated" : "live";
  else if (error) modeStatus = "backend offline";

  const tagClass = snapshot
    ? snapshot.demo
      ? "status-tag status-tag--demo"
      : "status-tag status-tag--live"
    : "status-tag";

  const canRun =
    Boolean(snapshot) && working.length > 0 && selectedCount > 0 && prompt.trim().length > 0 && !uploading;
  let hintText = "Ctrl/⌘ + Enter starts the relay.";
  if (isRunning) {
    hintText = run.stage?.label
      ? `${run.stage.label}. Stop cancels the remaining models.`
      : "Streaming the relay. Stop cancels the remaining models.";
  } else if (uploading) hintText = "Uploading files…";
  else if (working.length > 0 && selectedCount === 0) hintText = "Tick at least one model to run.";
  else if (mode === "extreme") hintText = "Extreme adds a deeper verification pass at every relay step and can take a couple of minutes.";
  else if (prompt.length >= MAX_PROMPT) hintText = "Prompt limit reached.";

  return (
    <div className="container console-page">
      <div className="console-head">
        <div>
          <h1 className="console-title">Console</h1>
          <p className="console-sub">
            Tick the models you want, pick a mode, write one prompt, and read the final answer after every
            selected model has checked and improved it in order. Each model reports as it finishes; nothing
            hides behind a second click.
          </p>
        </div>
        <div className="console-status">
          <span className={tagClass}>{modeStatus}</span>
          <span>{snapshot ? `${working.length} working ports` : "no panel yet"}</span>
          <div className="console-status-actions">
            <Link to="/setup" className="btn btn--green btn--sm add-key-btn" title="Add another provider key">
              <PlusIcon />
              Add key
            </Link>
            <button
              type="button"
              className="btn btn--quiet btn--sm gear-status-btn"
              onClick={() => setShowGear((prev) => !prev)}
              aria-expanded={showGear}
              aria-label="Model status and settings"
              title="Model status and settings"
            >
              <GearIcon />
            </button>
            <button
              type="button"
              className="btn btn--quiet btn--sm"
              onClick={refresh}
              disabled={busy || (!snapshot && !error)}
              aria-busy={busy ? "true" : "false"}
            >
              <RefreshIcon />
              {busy ? "Testing models…" : "Re-test models"}
            </button>
          </div>
        </div>
      </div>

      {showGear && (
        <div className="console-gear-box" role="region" aria-label="Model status and settings">
          {failed.length > 0 ? (
            <div className="picker-failed">
              <p className="picker-gear-heading">
                Unavailable models ({failed.length})
              </p>
              <ul>
                {failed.map((model) => (
                  <li key={model.id}>
                    <span className="index-model">{model.id}</span>
                    <span className="fail-reason">{model.error || "probe failed"}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="picker-gear-empty">All tested models answered cleanly.</p>
          )}
          <div className="setup">
            <div className="setup-body">
              {snapshot?.setup ? (
                <>
                  <p>
                    {snapshot.providers && snapshot.providers.length > 1
                      ? `Using ${snapshot.providers.length} provider keys saved on your account. Runs can relay models across all of them.`
                      : "Using the provider saved on your account. Runs relay the prompt through the models ticked in the panel."}
                  </p>
                  <p>
                    <Link to="/setup" className="text-btn text-btn--plain">
                      Manage provider keys
                    </Link>
                  </p>
                </>
              ) : snapshot && !snapshot.demo ? (
                <>
                  <p>Connected to the live API. Live runs relay the prompt through the tested working models in order.</p>
                  <p>
                    Live runs are limited by <code>REQUEST_QUOTA_PER_DAY</code> per signed-in account and{" "}
                    <code>GLOBAL_DAILY_RUNS</code> overall.
                  </p>
                  <p>
                    <Link to="/setup" className="text-btn text-btn--plain">
                      Connect your own provider
                    </Link>
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Demo mode is active. Twelve simulated models draft and improve answers locally until a live
                    provider is connected.
                  </p>
                  <p>
                    <Link to="/setup" className="text-btn text-btn--plain">
                      Connect your own provider
                    </Link>
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {snapshot?.demo && (
        <div className="demo-banner" role="note">
          <strong>Demo mode is on.</strong> Twelve simulated models draft and refine the answer locally so you can
          try the whole desk; every demo answer says it is simulated. Press re-test models once a live provider is
          connected, or{" "}
          <Link to="/setup" className="text-btn text-btn--plain">
            connect your own provider
          </Link>
          .
        </div>
      )}

      {!snapshot && error && (
        <div className="demo-banner" role="alert">
          <strong>The backend is not answering.</strong> {error} Start it from <code>backend/</code> with{" "}
          <code>uvicorn app.main:app --reload --port 8000</code>, then press re-test models.
        </div>
      )}

      <div className="console-grid">
        <aside className="history" aria-label="Saved runs in your account">
          <AccountBar account={account} />
          <button
            type="button"
            className="btn btn--quiet btn--sm history-new-btn"
            onClick={handleNewChat}
          >
            + New chat
          </button>
          <div className="history-head">
            <span className="history-title">History</span>
            {threads.length > 0 && (
              <button type="button" className="text-btn" onClick={handleClearAll} aria-label="Clear all saved runs">
                Clear
              </button>
            )}
          </div>
          {historyError ? (
            <div className="history-alert" role="alert">
              <span>{historyError}</span>
              {threadsState === "error" ? (
                <button
                  type="button"
                  className="text-btn text-btn--plain"
                  onClick={() => setHistoryReload((key) => key + 1)}
                >
                  Try again
                </button>
              ) : (
                <button type="button" className="text-btn text-btn--plain" onClick={() => setHistoryError("")}>
                  Dismiss
                </button>
              )}
            </div>
          ) : null}
          {threadsState === "loading" && threads.length === 0 ? (
            <p className="history-empty">Loading saved runs from your account…</p>
          ) : threads.length === 0 ? (
            <p className="history-empty">
              {threadsState === "error"
                ? "Saved runs are not available right now."
                : "Finished runs are saved to your account on the server."}
            </p>
          ) : (
            <ul className="history-list">
              {threads.map((thread) => {
                const active = viewed?.id === thread.id;
                return (
                  <li key={thread.id} className="history-item" data-active={active ? "true" : "false"}>
                    <button
                      type="button"
                      className="history-open"
                      disabled={isRunning}
                      aria-current={active ? "true" : undefined}
                      onClick={() => openThread(thread)}
                      title={
                        isRunning ? "Stop the run to open saved threads" : `Open saved run: ${oneLine(thread.prompt)}`
                      }
                    >
                      <span className="history-item-title">{thread.prompt}</span>
                      <span className="history-item-meta">
                        {formatClock(thread.createdAt)}, {modeLabel(thread.mode)}, {thread.demo ? "demo" : "live"},{" "}
                        {threadPassed(thread)} of {threadTotal(thread)} passed
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleDeleteThread(thread.id)}
                      aria-label={`Delete saved run: ${oneLine(thread.prompt, 60)}`}
                      title="Delete saved run"
                    >
                      <TrashIcon />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className="workbench" aria-label="Workbench">
          <ModelPicker
            snapshot={snapshot}
            working={working}
            failed={failed}
            visible={visible}
            filter={filter}
            selected={selected}
            selectedCount={selectedCount}
            isRunning={isRunning}
            error={error}
            busy={busy}
            onFilter={setFilter}
            onToggle={togglePort}
            onSelectAll={() => setSelected(snapshot?.setup ? new Set(working.map((m) => m.id)) : null)}
            onClear={() => setSelected(new Set())}
            onRefresh={refresh}
            onReload={reload}
          />

          <div className="composer">
            <label className="composer-label" htmlFor="prompt">
              prompt
            </label>
            <textarea
              id="prompt"
              ref={textareaRef}
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  if (!isRunning) handleRun();
                }
              }}
              maxLength={MAX_PROMPT}
              rows={4}
              placeholder="Ask one question. Selected models relay it in order."
              aria-describedby="prompt-hint"
            />

            {attachments.length > 0 || attachError ? (
              <div className="composer-attachments">
                {attachments.length > 0 ? (
                  <ul className="attach-list" aria-label="Attached media">
                    {attachments.map((item) => (
                      <li key={item.id} className="attach-chip">
                        {item.preview ? (
                          <img className="attach-thumb" src={item.preview} alt="" width="40" height="40" />
                        ) : null}
                        <span className="attach-meta">
                          <span className="attach-name" title={item.name}>
                            {item.name}
                          </span>
                          <span className="attach-size">{formatBytes(item.size)}</span>
                        </span>
                        <button
                          type="button"
                          className="icon-btn attach-remove"
                          onClick={() => removeAttachment(item.id)}
                          disabled={isRunning}
                          aria-label={`Remove ${item.name}`}
                          title="Remove attachment"
                        >
                          <XIcon />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {attachError ? (
                  <p className="attach-error" role="alert">
                    {attachError}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="composer-options">
              <fieldset className="mode-picker" disabled={isRunning}>
                <legend className="mode-legend">Mode</legend>
                <div className="mode-group">
                  {MODES.map((item) => (
                    <label key={item.key} className="mode-option" title={item.hint}>
                      <input
                        type="radio"
                        name="run-mode"
                        value={item.key}
                        checked={mode === item.key}
                        onChange={() => setMode(item.key)}
                      />
                      <span className="mode-pill">{item.label}</span>
                    </label>
                  ))}
                </div>
                <span className="mode-detail">{modeDetail(mode).detail}</span>
              </fieldset>

              <div className="attach-tools">
                <input
                  ref={fileInputRef}
                  className="visually-hidden"
                  type="file"
                  accept={ACCEPTED_MEDIA_ACCEPT}
                  multiple
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={handleFiles}
                />
                <button
                  type="button"
                  className="btn btn--quiet btn--sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isRunning || uploading || attachments.length >= MAX_IMAGES}
                  title="Attach PDF, image, video or audio"
                >
                  <ImageIcon />
                  {uploading
                    ? "Uploading…"
                    : attachments.length >= MAX_IMAGES
                      ? `Limit ${MAX_IMAGES} files`
                      : "Attach PDF/media"}
                </button>
              </div>
            </div>

            <div className="composer-foot">
              <div className="composer-meta">
                <span className="composer-count">
                  {prompt.length} / {MAX_PROMPT}
                </span>
                <span className="composer-hint" id="prompt-hint">
                  {hintText}
                </span>
              </div>
              <div className="composer-actions">
                {isRunning ? (
                  <button type="button" className="btn btn--quiet" onClick={stop}>
                    <StopIcon />
                    Stop run
                  </button>
                ) : (
                  <button type="button" className="btn btn--primary" onClick={handleRun} disabled={!canRun}>
                    Run panel
                    <ArrowRightIcon />
                  </button>
                )}
              </div>
            </div>
          </div>

          {shownRun ? (
            <RunView
              key={viewed ? viewed.id : "live"}
              run={shownRun}
              isHistory={Boolean(viewed)}
              sectionRef={runRef}
              backLabel={hasLiveRun ? "Back to current run" : "Start a new run"}
              onBack={() => setViewed(null)}
              onRetry={viewed ? undefined : handleRetry}
              onStop={viewed ? undefined : stop}
            />
          ) : (
            <EmptyRun onPick={pickStarter} />
          )}
        </section>
      </div>
    </div>
  );
}
