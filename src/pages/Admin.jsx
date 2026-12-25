import { Fragment, useEffect, useRef, useState } from "react";

import { ArrowRightIcon, EyeIcon, EyeOffIcon, RefreshIcon } from "../components/Icons.jsx";
import {
  fetchAdminChat,
  fetchAdminOverview,
  fetchAdminUserThreads,
} from "../lib/cloud.js";
import { formatBytes } from "../lib/files.js";
import { formatMs, oneLine } from "../lib/format.js";
import { renderMarkdown } from "../lib/markdown.js";
import { modeLabel } from "../lib/modes.js";
import { Link } from "../lib/router.jsx";
import { validateEmail } from "../lib/validation.js";

function formatWhen(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function fullName(person) {
  return [person?.firstName, person?.lastName].filter(Boolean).join(" ").trim();
}

function AdminBrand() {
  return (
    <Link to="/" className="brand admin-brand" aria-label="UNDUX AI home">
      <img className="brand-mark" src="/brand/undux-mark-128.png" alt="" width="32" height="32" />
      <span className="brand-word">UNDUX</span> <span className="brand-tag">AI</span>
    </Link>
  );
}

function AdminSignIn({ account }) {
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  useEffect(() => {
    if (step === "email") emailRef.current?.focus();
    else passwordRef.current?.focus();
  }, [step]);

  function submitEmail(event) {
    event.preventDefault();
    if (busy) return;
    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }
    setError("");
    setStep("password");
  }

  async function submitPassword(event) {
    event.preventDefault();
    if (busy || !account.configured) return;
    if (!password) {
      setError("Enter your password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await account.signIn(email, password);
      setPassword("");
      // On success the auth state changes and the dashboard check takes over.
    } catch (err) {
      setError(err?.message || "Sign-in failed. Try again.");
      setBusy(false);
      setPassword("");
      passwordRef.current?.focus();
    }
  }

  return (
    <div className="admin-gate">
      <div className="admin-gate-card">
        <p className="admin-kicker">restricted · owner access</p>
        <h1 className="admin-gate-title">Admin desk</h1>
        <p className="admin-gate-sub">
          {step === "email"
            ? "Step 1 of 2. Enter your admin email to continue."
            : "Step 2 of 2. Enter the password for this account."}
        </p>

        {!account.configured ? (
          <div className="form-error" role="alert">
            Sign-in is not configured on this build. Add the <code>VITE_FIREBASE_*</code> values to{" "}
            <code>frontend/.env.local</code> and restart the frontend.
          </div>
        ) : null}

        {step === "email" ? (
          <form className="admin-form" onSubmit={submitEmail} noValidate>
            <div className="field" data-invalid={error ? "true" : "false"}>
              <label className="field-label" htmlFor="admin-email">
                Email
              </label>
              <input
                id="admin-email"
                ref={emailRef}
                className="field-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck="false"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (error) setError("");
                }}
                aria-invalid={error ? "true" : "false"}
                aria-describedby={error ? "admin-gate-error" : undefined}
                maxLength={254}
                disabled={busy || !account.configured}
              />
            </div>
            {error ? (
              <div className="form-error" id="admin-gate-error" role="alert">
                {error}
              </div>
            ) : null}
            <button type="submit" className="btn btn--primary auth-submit" disabled={busy || !account.configured}>
              Continue
              <ArrowRightIcon />
            </button>
          </form>
        ) : (
          <form className="admin-form" onSubmit={submitPassword} noValidate>
            <div className="admin-chosen">
              <span className="admin-chosen-label">Signing in as</span>
              <span className="admin-chosen-email">{email.trim()}</span>
              <button
                type="button"
                className="text-btn text-btn--plain"
                onClick={() => {
                  setStep("email");
                  setPassword("");
                  setError("");
                }}
                disabled={busy}
              >
                Change
              </button>
            </div>
            <div className="field" data-invalid={error ? "true" : "false"}>
              <label className="field-label" htmlFor="admin-password">
                Password
              </label>
              <div className="password-field">
                <input
                  id="admin-password"
                  ref={passwordRef}
                  className="field-input field-input--password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (error) setError("");
                  }}
                  aria-invalid={error ? "true" : "false"}
                  aria-describedby={error ? "admin-gate-error" : undefined}
                  maxLength={128}
                  disabled={busy || !account.configured}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  disabled={busy || !account.configured}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </button>
              </div>
            </div>
            {error ? (
              <div className="form-error" id="admin-gate-error" role="alert">
                {error}
              </div>
            ) : null}
            <button type="submit" className="btn btn--primary auth-submit" disabled={busy || !account.configured}>
              {busy ? "Signing in…" : "Sign in"}
              <ArrowRightIcon />
            </button>
          </form>
        )}

        <p className="auth-foot">
          <Link to="/login" className="text-btn text-btn--plain">
            Back to user sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

function AdminChatDrawer({ chatId, onClose }) {
  const [chat, setChat] = useState(null);
  const [error, setError] = useState("");
  const closeRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setChat(null);
    setError("");
    fetchAdminChat(chatId)
      .then((data) => {
        if (!cancelled) setChat(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || "Could not load this chat.");
      });
    return () => {
      cancelled = true;
    };
  }, [chatId]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const models = Array.isArray(chat?.models) ? chat.models : [];
  const ports = chat?.ports && typeof chat.ports === "object" ? chat.ports : {};
  const attachments = Array.isArray(chat?.attachments) ? chat.attachments : [];
  const answerHtml = chat?.answer ? renderMarkdown(chat.answer) : "";

  return (
    <div className="admin-drawer-backdrop" role="presentation" onClick={onClose}>
      <div
        className="admin-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-drawer-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="admin-drawer-head">
          <div>
            <p className="admin-kicker">saved run</p>
            <h2 id="admin-drawer-title" className="admin-drawer-title">
              {chat ? oneLine(chat.prompt, 90) : "Loading run…"}
            </h2>
          </div>
          <button ref={closeRef} type="button" className="btn btn--quiet btn--sm" onClick={onClose}>
            Close
          </button>
        </div>

        {error ? (
          <div className="form-error" role="alert">
            {error}
          </div>
        ) : null}

        {!chat && !error ? (
          <div className="admin-drawer-loading">
            <span>Reading the saved run.</span>
            <div className="progress-line" aria-hidden="true" />
          </div>
        ) : null}

        {chat ? (
          <div className="admin-drawer-body">
            <dl className="admin-facts">
              <div>
                <dt>User</dt>
                <dd>
                  {chat.userName || "—"} · <span className="mono">{chat.userEmail || "—"}</span>
                </dd>
              </div>
              <div>
                <dt>When</dt>
                <dd>{formatWhen(chat.createdAt)}</dd>
              </div>
              <div>
                <dt>Mode</dt>
                <dd>
                  {modeLabel(chat.mode)} · {chat.demo ? "demo" : "live"}
                </dd>
              </div>
              <div>
                <dt>Latency</dt>
                <dd>{formatMs(chat.latencyMs)}</dd>
              </div>
              <div>
                <dt>Models</dt>
                <dd>
                  {Object.values(ports).filter((p) => p?.status === "done").length} answered of {models.length}
                </dd>
              </div>
              <div>
                <dt>Final model</dt>
                <dd className="mono">{chat.finalModel || chat.editorModel || "—"}</dd>
              </div>
            </dl>

            <section aria-label="Prompt">
              <h3 className="admin-section-title">Prompt</h3>
              <p className="admin-prompt">{chat.prompt}</p>
              {attachments.length > 0 ? (
                <ul className="admin-attachments">
                  {attachments.map((item) => (
                    <li key={item.id}>{item.name || "file"}</li>
                  ))}
                </ul>
              ) : null}
            </section>

            <section aria-label="Model ports">
              <h3 className="admin-section-title">Ports</h3>
              {models.length === 0 ? (
                <p className="admin-empty">No port details were saved for this run.</p>
              ) : (
                <ul className="admin-ports">
                  {models.map((model) => {
                    const port = ports[model.id] || {};
                    const status = port.status || "queued";
                    return (
                      <li key={model.id} className="admin-port" data-status={status}>
                        <span className="admin-port-name">{model.name || model.id}</span>
                        <span className="admin-port-id mono">{model.id}</span>
                        <span className="admin-port-state">
                          {status === "done" && port.latency_ms != null ? `done · ${formatMs(port.latency_ms)}` : status}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-label="Final answer">
              <h3 className="admin-section-title">Final answer</h3>
              {answerHtml ? (
                <div className="admin-answer markdown" dangerouslySetInnerHTML={{ __html: answerHtml }} />
              ) : (
                <p className="admin-empty">No answer text was saved for this run.</p>
              )}
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Admin({ account }) {
  const [state, setState] = useState({ phase: "loading", data: null, error: "" });
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    if (!account.ready) return undefined;
    if (!account.user) {
      setState({ phase: "gate", data: null, error: "" });
      return undefined;
    }
    let cancelled = false;
    setState((prev) => ({ phase: "loading", data: prev.phase === "ready" ? prev.data : null, error: "" }));
    fetchAdminOverview()
      .then((data) => {
        if (!cancelled) setState({ phase: "ready", data, error: "" });
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 403) setState({ phase: "denied", data: null, error: "" });
        else if (err?.status === 401) {
          setState({ phase: "denied", data: null, error: "Your session expired. Sign out and sign in again." });
        } else setState({ phase: "error", data: null, error: err?.message || "Could not load the admin overview." });
      });
    return () => {
      cancelled = true;
    };
  }, [account.ready, account.user?.uid, reloadKey]);

  async function handleSignOut() {
    setSignOutError("");
    try {
      await account.signOut();
    } catch (err) {
      setSignOutError(err?.message || "Sign-out did not finish.");
    }
  }

  const phase = !account.ready ? "loading" : state.phase;

  return (
    <div className="admin-page">
      <header className="admin-top">
        <div className="admin-top-left">
          <AdminBrand />
          <span className="admin-top-tag">admin</span>
        </div>
        <div className="admin-top-right">
          {account.user ? (
            <>
              <span className="admin-signed" title={account.user.email}>
                {account.user.email}
              </span>
              <button type="button" className="text-btn text-btn--plain" onClick={handleSignOut}>
                Sign out
              </button>
            </>
          ) : null}
          <Link to="/" className="btn btn--quiet btn--sm">
            Open app
          </Link>
        </div>
      </header>

      <main className="admin-main" id="main" tabIndex={-1}>
        {signOutError ? (
          <div className="container">
            <div className="form-error" role="alert">
              {signOutError}
            </div>
          </div>
        ) : null}

        {phase === "gate" ? <AdminSignIn account={account} /> : null}

        {phase === "loading" ? (
          <div className="admin-gate">
            <div className="admin-gate-card admin-gate-card--status">
              <p className="admin-kicker">checking access</p>
              <h1 className="admin-gate-title">Admin desk</h1>
              <p className="admin-gate-sub" role="status">
                Verifying your account with the server.
              </p>
              <div className="progress-line" aria-hidden="true" />
            </div>
          </div>
        ) : null}

        {phase === "denied" ? (
          <div className="admin-gate">
            <div className="admin-gate-card">
              <p className="admin-kicker">access denied</p>
              <h1 className="admin-gate-title">Owner access only</h1>
              <p className="admin-gate-sub">
                {state.error || "This desk is reserved for the site owner. Your account does not have admin access."}
              </p>
              <div className="admin-gate-actions">
                <Link to="/" className="btn btn--primary">
                  Back to UNDUX AI
                </Link>
                <button type="button" className="btn btn--quiet" onClick={handleSignOut}>
                  Sign out
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {phase === "error" ? (
          <div className="admin-gate">
            <div className="admin-gate-card">
              <p className="admin-kicker">admin overview</p>
              <h1 className="admin-gate-title">Could not load the desk</h1>
              <p className="admin-gate-sub" role="alert">
                {state.error || "The backend did not answer. Try again."}
              </p>
              <div className="admin-gate-actions">
                <button type="button" className="btn btn--primary" onClick={() => setReloadKey((key) => key + 1)}>
                  <RefreshIcon />
                  Try again
                </button>
                <Link to="/" className="btn btn--quiet">
                  Open app
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        {phase === "ready" && state.data ? (
          <AdminDashboard
            data={state.data}
            onRefresh={() => setReloadKey((key) => key + 1)}
            onOpenChat={setSelectedId}
          />
        ) : null}

        {selectedId ? <AdminChatDrawer chatId={selectedId} onClose={() => setSelectedId(null)} /> : null}
      </main>
    </div>
  );
}

function AdminStorageApiDashboard({ provider, storage, firebaseSync, stats }) {
  const used = Number(provider?.usedToday ?? 0);
  const globalLimit = Number(provider?.globalDailyLimit ?? -1);
  const perUserLimit = Number(provider?.perUserDailyLimit ?? -1);
  const pct = globalLimit > 0 ? Math.min(100, Math.round((used / globalLimit) * 100)) : 0;

  const sqliteBytes = Number(storage?.sqliteBytes ?? 0);
  const uploadBytes = Number(storage?.uploadBytes ?? 0);
  const totalBytes = Number(storage?.totalBytes ?? sqliteBytes + uploadBytes);
  const uploadFiles = Number(storage?.uploadFiles ?? 0);

  return (
    <section className="admin-panel" aria-labelledby="admin-storage-title">
      <div className="admin-panel-head">
        <h2 id="admin-storage-title" className="admin-panel-title">
          Storage &amp; API dashboard
        </h2>
        <span className="admin-count">
          {firebaseSync?.enabled ? `Firebase: ${firebaseSync.projectId}` : "Local storage"}
        </span>
      </div>
      <div className="admin-storage-grid">
        <div className="admin-storage-block">
          <p className="admin-stat-label">Provider &amp; daily quota</p>
          <dl className="admin-kv">
            <div>
              <dt>Provider</dt>
              <dd>{provider?.apiKeySet ? "Live (server-side)" : "Demo mode"}</dd>
            </div>
            <div>
              <dt>Models</dt>
              <dd className="num">
                {provider?.workingModels ?? 0} working · {provider?.failedModels ?? 0} failed
              </dd>
            </div>
            <div>
              <dt>Global runs today</dt>
              <dd className="num">
                {used}
                {globalLimit >= 0 ? ` / ${globalLimit}` : " (unlimited)"}
              </dd>
            </div>
            <div>
              <dt>Per-user limit</dt>
              <dd className="num">{perUserLimit >= 0 ? `${perUserLimit} / day` : "Unlimited"}</dd>
            </div>
          </dl>
          {globalLimit > 0 ? (
            <div className="admin-meter-wrap">
              <div className="admin-meter" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <span className="admin-meter-fill" style={{ width: `${pct}%` }} />
              </div>
              <span className="admin-stat-note">{pct}% of daily budget used</span>
            </div>
          ) : null}
        </div>

        <div className="admin-storage-block">
          <p className="admin-stat-label">Storage breakdown</p>
          <dl className="admin-kv">
            <div>
              <dt>Total stored</dt>
              <dd className="num">{formatBytes(totalBytes)}</dd>
            </div>
            <div>
              <dt>Database (SQLite)</dt>
              <dd className="num">{formatBytes(sqliteBytes)}</dd>
            </div>
            <div>
              <dt>Uploaded media</dt>
              <dd className="num">
                {uploadFiles} {uploadFiles === 1 ? "file" : "files"} · {formatBytes(uploadBytes)}
              </dd>
            </div>
            <div>
              <dt>Records</dt>
              <dd className="num">
                {stats.totalUsers ?? 0} users · {stats.totalChats ?? 0} saved runs ·{" "}
                {stats.savedSetups ?? 0} saved setups
              </dd>
            </div>
            <div>
              <dt>Firebase sync</dt>
              <dd>
                {firebaseSync?.enabled
                  ? firebaseSync.storageEnabled
                    ? `Firestore + Storage (${firebaseSync.bucket})`
                    : "Firestore connected (Storage off)"
                  : "Local only"}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}

function AdminDashboard({ data, onRefresh, onOpenChat }) {
  const stats = data.stats || {};
  const users = Array.isArray(data.users) ? data.users : [];
  const chats = Array.isArray(data.recentChats) ? data.recentChats : [];
  const provider = data.provider || null;
  const [openUid, setOpenUid] = useState(null);
  const [folderData, setFolderData] = useState({});

  async function toggleUserFolder(uid) {
    if (openUid === uid) {
      setOpenUid(null);
      return;
    }
    setOpenUid(uid);
    setFolderData((prev) => ({ ...prev, [uid]: { loading: true, error: "", threads: prev[uid]?.threads || [] } }));
    try {
      const res = await fetchAdminUserThreads(uid);
      setFolderData((prev) => ({
        ...prev,
        [uid]: { loading: false, error: "", threads: Array.isArray(res?.threads) ? res.threads : [] },
      }));
    } catch (err) {
      setFolderData((prev) => ({
        ...prev,
        [uid]: { loading: false, error: err?.message || "Could not open folder.", threads: [] },
      }));
    }
  }

  const savedSetups = stats.savedSetups ?? users.filter((user) => user.setup?.configured).length;
  const cards = [
    { label: "Total users", value: stats.totalUsers ?? 0, note: "registered accounts" },
    { label: "Saved setups", value: savedSetups, note: "providers saved per account" },
    { label: "Saved runs", value: stats.totalChats ?? 0, note: "server-side history" },
    { label: "Active today", value: stats.activeToday ?? 0, note: "signed in since midnight" },
    { label: "Runs today", value: stats.chatsToday ?? 0, note: "since midnight UTC" },
    { label: "Avg live latency", value: formatMs(stats.avgLatencyMs ?? 0), note: "finished live runs" },
    { label: "Working models", value: provider?.workingModels ?? 0, note: provider ? (provider.demo ? "demo panel" : provider.label) : "provider" },
  ];

  return (
    <div className="container admin-body">
      <div className="admin-head">
        <div>
          <p className="admin-kicker">owner overview</p>
          <h1 className="admin-title">Signal desk admin</h1>
          <p className="admin-sub">
            Accounts, saved setups, saved runs and live provider status. Passwords and provider API keys never
            appear here.
          </p>
        </div>
        <div className="admin-head-actions">
          <span className={provider?.demo ? "status-tag status-tag--demo" : "status-tag status-tag--live"}>
            {provider ? (provider.demo ? "demo mode, simulated" : `live, ${provider.label}`) : "provider unknown"}
          </span>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onRefresh}>
            <RefreshIcon />
            Refresh
          </button>
        </div>
      </div>

      <section className="admin-stats" aria-label="Key numbers">
        {cards.map((card) => (
          <div key={card.label} className="admin-stat">
            <span className="admin-stat-label">{card.label}</span>
            <span className="admin-stat-value">{card.value}</span>
            <span className="admin-stat-note">{card.note}</span>
          </div>
        ))}
      </section>

      <section className="admin-panel" aria-labelledby="admin-users-title">
        <div className="admin-panel-head">
          <h2 id="admin-users-title" className="admin-panel-title">
            Users &amp; folders
          </h2>
          <span className="admin-count">{users.length}</span>
        </div>
        {users.length === 0 ? (
          <p className="admin-empty">No accounts yet. New sign-ups appear here after their first visit.</p>
        ) : (
          <div className="admin-table-wrap" tabIndex={0} role="region" aria-label="Users table, scrollable">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Joined</th>
                  <th scope="col">Last sign-in</th>
                  <th scope="col">Setup</th>
                  <th scope="col">Saved runs</th>
                  <th scope="col">Last run</th>
                  <th scope="col">Folder</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const isOpen = openUid === user.uid;
                  const folder = folderData[user.uid];
                  return (
                    <Fragment key={user.uid}>
                      <tr>
                        <td>{fullName(user) || "—"}</td>
                        <td className="mono">{user.email || "—"}</td>
                        <td>{formatWhen(user.createdAt)}</td>
                        <td>{formatWhen(user.lastLoginAt)}</td>
                        <td>
                          {user.setup?.configured ? (
                            <span
                              className="admin-setup-cell"
                              title={`${user.setup.providerLabel || "Saved provider"} · ${
                                user.setup.baseUrl || ""
                              } · updated ${formatWhen(user.setup.updatedAt)}`}
                            >
                              <span className="admin-setup-provider">
                                {user.setup.providerLabel || "Saved provider"}
                              </span>
                              <span className="admin-setup-counts">
                                {user.setup.selectedCount ?? 0} of {user.setup.modelsCount ?? 0} selected
                              </span>
                            </span>
                          ) : (
                            <span className="admin-setup-off">Not set</span>
                          )}
                        </td>
                        <td className="num">{user.chatCount ?? 0}</td>
                        <td>{formatWhen(user.lastChatAt)}</td>
                        <td>
                          <button
                            type="button"
                            className="text-btn text-btn--plain"
                            aria-expanded={isOpen}
                            onClick={() => toggleUserFolder(user.uid)}
                          >
                            {isOpen ? "Close" : "Open"}
                          </button>
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="admin-folder-row">
                          <td colSpan={8}>
                            {folder?.loading ? (
                              <p className="admin-empty">Opening folder for {user.email || user.uid}…</p>
                            ) : folder?.error ? (
                              <p className="admin-empty">{folder.error}</p>
                            ) : !folder?.threads?.length ? (
                              <p className="admin-empty">No saved runs in this user&apos;s folder yet.</p>
                            ) : (
                              <ul className="admin-folder-list">
                                {folder.threads.map((item) => (
                                  <li key={item.id} className="admin-folder-item">
                                    <span className="admin-folder-prompt" title={item.prompt}>
                                      {oneLine(item.prompt, 90)}
                                    </span>
                                    <span className="admin-folder-meta">
                                      {formatWhen(item.createdAt)} · {modeLabel(item.mode)} · {item.answered}/{item.modelsCount}
                                    </span>
                                    <button
                                      type="button"
                                      className="text-btn text-btn--plain"
                                      onClick={() => onOpenChat(item.id)}
                                    >
                                      View
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AdminStorageApiDashboard
        provider={provider}
        storage={data.storage}
        firebaseSync={data.firebaseSync}
        stats={stats}
      />

      <section className="admin-panel" aria-labelledby="admin-chats-title">
        <div className="admin-panel-head">
          <h2 id="admin-chats-title" className="admin-panel-title">
            Recent runs
          </h2>
          <span className="admin-count">{chats.length}</span>
        </div>
        {chats.length === 0 ? (
          <p className="admin-empty">No saved runs yet. Finished console runs appear here.</p>
        ) : (
          <div className="admin-table-wrap" tabIndex={0} role="region" aria-label="Recent runs table, scrollable">
            <table className="admin-table admin-table--chats">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">User</th>
                  <th scope="col">Mode</th>
                  <th scope="col">Prompt</th>
                  <th scope="col">Answered</th>
                  <th scope="col">Latency</th>
                  <th scope="col">Type</th>
                  <th scope="col">
                    <span className="visually-hidden">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {chats.map((chat) => (
                  <tr key={chat.id}>
                    <td className="admin-nowrap">{formatWhen(chat.createdAt)}</td>
                    <td className="mono">{chat.userEmail || "—"}</td>
                    <td>{modeLabel(chat.mode)}</td>
                    <td className="admin-prompt-cell" title={chat.prompt}>
                      {oneLine(chat.prompt, 80)}
                    </td>
                    <td className="num">
                      {chat.answered}/{chat.modelsCount}
                    </td>
                    <td className="admin-nowrap">{formatMs(chat.latencyMs)}</td>
                    <td>
                      <span className="admin-type" data-demo={chat.demo ? "true" : "false"}>
                        {chat.demo ? "demo" : "live"}
                      </span>
                    </td>
                    <td>
                      <button type="button" className="text-btn text-btn--plain" onClick={() => onOpenChat(chat.id)}>
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
