import { useCallback, useEffect, useRef, useState } from "react";

import { LiquidWaves } from "../components/LiquidWaves.jsx";
import { ArrowRightIcon, CheckIcon, EyeIcon, EyeOffIcon, PlusIcon, XIcon } from "../components/Icons.jsx";
import {
  fetchSetup,
  saveSetupLegacy,
  saveSetupProviders,
  saveSetupSelections,
  testSavedSetupKey,
  testSetup,
} from "../lib/cloud.js";
import { formatMs } from "../lib/format.js";
import { Link, navigate } from "../lib/router.jsx";
import {
  backendSupportsMulti,
  firstProviderBlocker,
  createProviderDraft,
  legacySavePayload,
  providerBlockers,
  providerCollapsedSummary,
  providerModels,
  providerModelsMeta,
  providerNeedsTest,
  providerSelectedIds,
  providersFromView,
  providersNeedCredentials,
  providersHaveSelections,
  providersToSave,
  providersToSelections,
  providerTestPayload,
  trimSlash,
  toggleModelId,
  validateProviderTest,
} from "../lib/setup.js";

function Notice({ notice, onDismiss }) {
  const error = notice.kind === "error";
  return (
    <div className={`setup-notice setup-notice--${error ? "error" : "success"}`} role={error ? "alert" : "status"}>
      <span className="setup-notice-icon" aria-hidden="true">
        {error ? "!" : <CheckIcon width={16} height={16} />}
      </span>
      <div className="setup-notice-body">
        <p className="setup-notice-title">{notice.title}</p>
        <p className="setup-notice-text">{notice.message}</p>
      </div>
      <button type="button" className="setup-notice-close" onClick={onDismiss} aria-label="Dismiss notification" title="Dismiss">
        <XIcon />
      </button>
    </div>
  );
}

function ProviderCard({
  index,
  provider,
  ids,
  busy,
  onTest,
  onToggle,
  onSelectAll,
  onClear,
  onRemove,
  onToggleCollapsed,
  onBaseUrlChange,
  onApiKeyChange,
  onToggleKey,
  showKey,
}) {
  const collapsed = Boolean(provider.collapsed);
  const models = providerModels(provider);
  const selectedIds = providerSelectedIds(provider);
  const allSelected = models.length > 0 && selectedIds.length === models.length;
  const dirty = providerNeedsTest(provider);
  const selectedCount = selectedIds.length;
  const title = provider.keyId ? provider.label || "Saved provider" : "New provider";
  const fieldErrors = provider.fieldErrors || {};

  return (
    <section
      className="setup-provider"
      data-provider-index={index}
      data-dirty={dirty ? "true" : "false"}
      data-collapsed={collapsed ? "true" : "false"}
    >
      <header className="setup-provider-head">
        <div className="setup-provider-heading">
          <h3 className="setup-provider-title">
            <span className="setup-provider-name">Provider {index + 1}</span>
            <span className="setup-provider-kind">{provider.keyId ? "saved key" : "new key"}</span>
          </h3>
          <p className="setup-provider-sub">{title}</p>
        </div>
        <div className="setup-provider-actions-head">
          <button
            type="button"
            className="setup-collapse-provider"
            onClick={() => onToggleCollapsed(index)}
            aria-expanded={!collapsed}
            aria-label={`${collapsed ? "Expand" : "Minimize"} provider ${index + 1}`}
            title={collapsed ? "Expand this provider" : "Minimize this provider"}
          >
            <span className="setup-collapse-chevron" aria-hidden="true" data-collapsed={collapsed ? "true" : "false"}>
              ▾
            </span>
            {collapsed ? "Expand" : "Minimize"}
          </button>
          <button
            type="button"
            className="setup-remove-provider"
            onClick={() => onRemove(index)}
            aria-label={`Remove provider ${index + 1}`}
            title="Remove this provider key"
          >
            Remove
          </button>
        </div>
      </header>

      {collapsed ? (
        <p className="setup-provider-summary">{providerCollapsedSummary(provider)}</p>
      ) : (
        <div className="setup-provider-body">
          <div className="setup-provider-creds">
            <div className="setup-field" data-invalid={fieldErrors.baseUrl ? "true" : "false"}>
              <label className="setup-label" htmlFor={ids.baseUrl}>
                API address
              </label>
              <input
                id={ids.baseUrl}
                className="setup-input"
                type="url"
                data-provider-index={index}
                inputMode="url"
                autoComplete="url"
                autoCapitalize="none"
                spellCheck="false"
                placeholder="https://api.example.com/v1"
                value={provider.baseUrl}
                onChange={onBaseUrlChange}
                disabled={busy}
                aria-invalid={fieldErrors.baseUrl ? "true" : "false"}
                aria-describedby={fieldErrors.baseUrl ? `${ids.baseUrl}-error` : undefined}
                maxLength={512}
                required
              />
              {fieldErrors.baseUrl ? (
                <p className="setup-error" id={`${ids.baseUrl}-error`} role="alert">
                  {fieldErrors.baseUrl}
                </p>
              ) : null}
            </div>

            <div className="setup-field" data-invalid={fieldErrors.apiKey ? "true" : "false"}>
              <label className="setup-label" htmlFor={ids.apiKey}>
                API key
              </label>
              <div className="setup-key-row">
                <div className="setup-key-wrap">
                  <input
                    id={ids.apiKey}
                    className="setup-input"
                    type={showKey ? "text" : "password"}
                    data-provider-index={index}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck="false"
                    placeholder={
                      provider.keyId && !provider.apiKey.trim()
                        ? "Saved key active — paste a new key to replace it"
                        : "Paste your API key"
                    }
                    value={provider.apiKey}
                    onChange={onApiKeyChange}
                    disabled={busy}
                    aria-invalid={fieldErrors.apiKey ? "true" : "false"}
                    aria-describedby={fieldErrors.apiKey ? `${ids.apiKey}-error` : undefined}
                    maxLength={4096}
                    required
                  />
                  <button
                    type="button"
                    className="setup-eye"
                    onClick={onToggleKey}
                    aria-label={showKey ? "Hide API key" : "Show API key"}
                    aria-pressed={showKey}
                    title={showKey ? "Hide API key" : "Show API key"}
                    disabled={busy || !provider.apiKey}
                  >
                    {showKey ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                </div>
                <button
                  type="button"
                  className="setup-test-btn"
                  onClick={() => onTest(index)}
                  disabled={busy}
                  aria-busy={provider.testing ? "true" : "false"}
                >
                  {provider.testing ? <span className="setup-test-spinner" aria-hidden="true" /> : null}
                  <span>{provider.testing ? "TESTING…" : "TEST"}</span>
                </button>
              </div>
              {provider.keyId && !provider.apiKey.trim() ? (
                <p className="setup-hint">Leave blank to keep and test the saved key.</p>
              ) : null}
              {fieldErrors.apiKey ? (
                <p className="setup-error" id={`${ids.apiKey}-error`} role="alert">
                  {fieldErrors.apiKey}
                </p>
              ) : null}
              {provider.error ? (
                <p className="setup-error" role="alert">
                  {provider.error}
                </p>
              ) : null}
            </div>
          </div>

          <div className="setup-models">
            <div className="setup-models-head">
              <div>
                <h4 className="setup-models-title">Models</h4>
                <p className="setup-models-meta">{providerModelsMeta(provider)}</p>
              </div>
              {models.length > 0 ? (
                <div className="setup-tools">
                  <button
                    type="button"
                    className="setup-select-all"
                    onClick={() => onSelectAll(index)}
                    disabled={busy || allSelected}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="setup-clear"
                    onClick={() => onClear(index)}
                    disabled={busy || selectedCount === 0}
                  >
                    Clear
                  </button>
                </div>
              ) : null}
            </div>

            {models.length === 0 ? (
              <p className="setup-models-empty">
                <span className="setup-dots-glyph" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                {provider.testing
                  ? "Testing this provider and listing its models…"
                  : dirty
                    ? "Press TEST to check this provider's address and key, then its working models appear here."
                    : "No models to show yet. Press TEST to check this provider."}
              </p>
            ) : (
              <>
                {provider.keyId && !dirty && !provider.testedDraft ? (
                  <p className="setup-saved-note">Saved on your account — tick the models to keep.</p>
                ) : null}
                <ul className="setup-model-list" aria-label={`Models for provider ${index + 1}`}>
                  {models.map((model) => {
                    const name = model.name || model.id;
                    const checked = provider.selected.has(model.id);
                    const latency = model.latency_ms != null ? `, tested in ${formatMs(model.latency_ms)}` : "";
                    return (
                      <li key={model.id}>
                        <label
                          className="setup-model"
                          data-checked={checked ? "true" : "false"}
                          title={`${name} · ${model.id}${latency}`}
                        >
                          <input
                            type="checkbox"
                            className="setup-model-input"
                            checked={checked}
                            onChange={() => onToggle(index, model.id)}
                            disabled={busy}
                          />
                          <span className="setup-dot" aria-hidden="true">
                            <span className="setup-dot-core" />
                          </span>
                          <span className="setup-model-text">
                            <span className="setup-model-name">{name}</span>
                            <span className="setup-model-id">{model.id}</span>
                          </span>
                          {model.latency_ms != null ? (
                            <span className="setup-model-latency" aria-hidden="true">
                              {formatMs(model.latency_ms)}
                            </span>
                          ) : null}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Presentational screen, exported so the design can be previewed in isolation
 * without touching the live API.
 */
export function SetupScreen({
  mainRef,
  phase,
  providers,
  notice,
  loadError,
  saving,
  showKey,
  onAddProvider,
  onRemoveProvider,
  onToggleCollapsed,
  onTest,
  onToggle,
  onSelectAll,
  onClear,
  onBaseUrlChange,
  onApiKeyChange,
  onToggleKey,
  onSave,
  onDismissNotice,
  onReloadSaved,
}) {
  const ready = phase === "ready";
  const busy = !ready || saving || providers.some((provider) => provider.testing);
  const saveModeBlocked = !ready || !providersHaveSelections(providers) || Boolean(firstProviderBlocker(providers));
  const canSave = ready && !saving && !saveModeBlocked;
  const blocker = firstProviderBlocker(providers);

  let footNote = "Press TEST on each provider to see which models answer.";
  if (!ready) footNote = "Loading your saved setup…";
  else if (saving) footNote = "Saving your providers…";
  else if (busy) footNote = "Testing the provider and every model it lists. This can take a moment.";
  else if (blocker) footNote = blocker;
  else if (providersNeedCredentials(providers))
    footNote = "Ready to save every provider and its models for your console runs.";
  else footNote = "Ready to save this selection for your console runs.";

  return (
    <main id="main" ref={mainRef} tabIndex={-1} className="setup-page">
      <LiquidWaves />

      <div className="setup-shell">
        <header className="setup-top">
          <Link to="/" className="setup-brand">
            <img src="/brand/undux-mark-128.png" alt="" width="32" height="32" />
            <span className="setup-brand-word">
              UNDUX <span className="setup-brand-tag">AI</span>
            </span>
          </Link>
          <Link to="/console" className="setup-skip" title="Skip setup and open the console">
            Skip
            <ArrowRightIcon />
          </Link>
        </header>

        <div className="setup-stage">
          <section className="setup-card" aria-labelledby="setup-title">
            <header className="setup-head">
              <h1 id="setup-title" className="setup-title">
                Connect your models
              </h1>
              <p className="setup-lede">
                Add each provider's address and API key, press TEST, and tick its models. One run can mix models from
                every key.
              </p>
            </header>

            {loadError ? (
              <div className="setup-load-error" role="alert">
                <span>{loadError}</span>
                <button type="button" className="setup-retry" onClick={onReloadSaved}>
                  Try again
                </button>
              </div>
            ) : null}

            <form
              className="setup-form"
              onSubmit={(event) => {
                event.preventDefault();
              }}
              noValidate
            >
              {providers.length === 0 ? (
                <div className="setup-provider-empty">
                  <p>No provider keys yet. Add your first key to start running models.</p>
                  <button type="button" className="setup-add-provider" onClick={onAddProvider}>
                    <PlusIcon /> Add key
                  </button>
                </div>
              ) : (
                <div className="setup-providers">
                {providers.map((provider, index) => (
                  <ProviderCard
                    key={provider.keyId || `new-${index}`}
                    index={index}
                    provider={provider}
                    total={providers.length}
                    ids={
                      index === 0
                        ? { baseUrl: "setup-base-url", apiKey: "setup-api-key" }
                        : {
                            baseUrl: `setup-base-url-${index + 1}`,
                            apiKey: `setup-api-key-${index + 1}`,
                          }
                    }
                    busy={busy}
                    onTest={onTest}
                    onToggle={onToggle}
                    onSelectAll={onSelectAll}
                    onClear={onClear}
                    onRemove={onRemoveProvider}
                    onBaseUrlChange={onBaseUrlChange}
                    onApiKeyChange={onApiKeyChange}
                    onToggleKey={onToggleKey}
                    onToggleCollapsed={onToggleCollapsed}
                    showKey={showKey}
                  />
                ))}
                </div>
              )}

              <div className="setup-provider-actions">
                <button type="button" className="setup-add-provider" onClick={onAddProvider}>
                  <PlusIcon /> Add key
                </button>
                <span className="setup-provider-actions-note">
                  Each key keeps its own address, models and selection.
                </span>
              </div>
            </form>

            <footer className="setup-foot">
              <p className="setup-foot-note">{footNote}</p>
              <button type="button" className="setup-save-btn" onClick={onSave} disabled={!canSave}>
                {saving ? "Saving…" : "Save & open console"}
                <ArrowRightIcon />
              </button>
            </footer>
          </section>
        </div>
      </div>

      <div className="setup-toast-rail">
        {notice ? <Notice notice={notice} onDismiss={onDismissNotice} /> : null}
      </div>
    </main>
  );
}

export function Setup({ account, mainRef }) {
  const uid = account?.user?.uid || "";
  const [phase, setPhase] = useState("loading");
  const [providers, setProviders] = useState([createProviderDraft()]);
  const [saving, setSaving] = useState(false);
  const [multiSupported, setMultiSupported] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [notice, setNotice] = useState(null);
  const [loadError, setLoadError] = useState("");

  const aliveRef = useRef(true);

  const loadSaved = useCallback(async () => {
    try {
      const view = await fetchSetup();
      if (!aliveRef.current) return;
      setMultiSupported(backendSupportsMulti(view));
      if (view?.configured) {
        setProviders(providersFromView(view));
      } else {
        setProviders([createProviderDraft()]);
      }
      setLoadError("");
      setPhase("ready");
    } catch (err) {
      if (!aliveRef.current) return;
      setLoadError(err?.message || "Could not load your saved setup.");
      setPhase("ready");
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    setPhase("loading");
    setNotice(null);
    setLoadError("");
    setShowKey(false);
    loadSaved();
    return () => {
      aliveRef.current = false;
    };
  }, [uid, loadSaved]);

  function patchProvider(index, patch) {
    setProviders((previous) =>
      previous.map((provider, i) => {
        if (i !== index) return provider;
        const next = { ...provider, ...patch };
        if (patch.baseUrl !== undefined || patch.apiKey !== undefined) {
          next.testedDraft = false;
          next.tested = null;
          next.error = "";
          next.fieldErrors = {};
          if (!providerNeedsTest(next)) {
            next.selected = new Set(provider.savedSelected);
          } else {
            const allowed = new Set(provider.savedModels.map((model) => model.id));
            next.selected = new Set([...provider.selected].filter((id) => allowed.has(id)));
          }
        }
        return next;
      }),
    );
  }

  function updateProvider(index, patch) {
    setProviders((previous) => previous.map((provider, i) => (i === index ? { ...provider, ...patch } : provider)));
  }

  async function handleTest(index) {
    if (saving) return;
    const provider = providers[index];
    if (!provider || provider.testing) return;
    const errors = validateProviderTest(provider);
    if (Object.keys(errors).length > 0) {
      updateProvider(index, { fieldErrors: errors, collapsed: false });
      setNotice({
        kind: "error",
        title: "Test failed",
        message: errors.baseUrl || errors.apiKey,
      });
      return;
    }
    updateProvider(index, { fieldErrors: {}, testing: true, error: "", collapsed: false });
    setNotice(null);
    const wasDirty = providerNeedsTest(provider);
    const payload = providerTestPayload(provider);
    try {
      const result =
        payload.key_id && !payload.api_key
          ? await testSavedSetupKey(payload.key_id)
          : await testSetup({ baseUrl: payload.base_url, apiKey: payload.api_key });
      const found = (Array.isArray(result?.models) ? result.models : []).filter((model) => model && model.id);
      if (found.length === 0) {
        throw new Error("The provider returned no working models. Try again in a moment.");
      }
      const kept = wasDirty ? new Set() : new Set([...provider.selected].filter((id) => found.some((model) => model.id === id)));
      updateProvider(index, {
        testing: false,
        testedDraft: true,
        tested: {
          baseUrl: trimSlash(result?.base_url || provider.baseUrl),
          providerLabel: result?.provider_label || "Provider",
          models: found,
        },
        selected: kept,
        error: "",
        label: result?.provider_label || provider.label,
      });
      setNotice({
        kind: "success",
        title: "Excellent",
        message: "Provider tested. Tick the models you want for this key.",
      });
    } catch (err) {
      updateProvider(index, {
        testing: false,
        error: err?.message || "Could not test those credentials. Try again.",
        collapsed: false,
      });
      setNotice({
        kind: "error",
        title: "Test failed",
        message: err?.message || "Could not test those credentials. Try again.",
      });
    }
  }

  function handleToggle(index, id) {
    if (saving) return;
    updateProvider(index, { selected: toggleModelId(providers[index]?.selected || new Set(), id) });
  }

  function handleSelectAll(index) {
    if (saving) return;
    const provider = providers[index];
    if (!provider) return;
    const models = providerModels(provider);
    updateProvider(index, {
      selected: new Set(models.map((model) => model.id)),
    });
  }

  function handleClear(index) {
    if (saving) return;
    updateProvider(index, { selected: new Set() });
  }

  function handleAddProvider() {
    setNotice(null);
    // Minimize the cards already on screen so adding keys stays compact; only
    // the newest card starts open.
    setProviders((previous) => [
      ...previous.map((provider) => ({ ...provider, collapsed: true })),
      { ...createProviderDraft(), collapsed: false },
    ]);
  }

  function handleToggleCollapsed(index) {
    const provider = providers[index];
    if (!provider) return;
    updateProvider(index, { collapsed: !provider.collapsed });
  }

  function handleRemoveProvider(index) {
    setNotice(null);
    setProviders((previous) => previous.filter((_, i) => i !== index));
  }

  async function handleSave() {
    if (saving) return;
    const blockers = providerBlockers(providers);
    if (blockers.length > 0) {
      // Never leave a blocking provider minimized where its missing TEST or
      // selection cannot be seen.
      const expand = new Set(blockers.map((blocker) => blocker.index));
      setProviders((previous) =>
        previous.map((provider, index) =>
          expand.has(index) && provider.collapsed ? { ...provider, collapsed: false } : provider,
        ),
      );
      setNotice({
        kind: "error",
        title: "Not ready to save",
        message: firstProviderBlocker(providers),
      });
      return;
    }
    if (!multiSupported && providers.length > 1) {
      setNotice({
        kind: "error",
        title: "Backend needs an update",
        message:
          "This backend only supports one provider key. Restart it with the latest code (or redeploy it), then save all keys together. For now, remove the extra keys to save just one.",
      });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      if (!multiSupported) {
        // Older backend: save the single provider with the legacy shape it understands.
        const provider = providers[0];
        if (!String(provider?.apiKey || "").trim()) {
          setSaving(false);
          setNotice({
            kind: "error",
            title: "Paste the API key",
            message:
              "This backend does not know your saved key, so paste the provider API key, press TEST, tick its models, then save.",
          });
          return;
        }
        await saveSetupLegacy(legacySavePayload(provider));
      } else if (providersNeedCredentials(providers)) {
        await saveSetupProviders(providersToSave(providers));
      } else {
        await saveSetupSelections(providersToSelections(providers));
      }
      navigate("/console");
    } catch (err) {
      setSaving(false);
      const raw = err?.message || "Your providers were not saved. Try again.";
      setNotice({
        kind: "error",
        title: "Could not save",
        message: /field required/i.test(raw)
          ? "The server rejected the save because a required field was missing — the running backend is probably older than this page. Restart or redeploy the backend with the latest code, then try again."
          : raw,
      });
    }
  }

  function handleReloadSaved() {
    setLoadError("");
    setPhase("loading");
    loadSaved();
  }

  return (
    <SetupScreen
      mainRef={mainRef}
      phase={phase}
      providers={providers}
      notice={notice}
      loadError={loadError}
      saving={saving}
      showKey={showKey}
      onAddProvider={handleAddProvider}
      onRemoveProvider={handleRemoveProvider}
      onToggleCollapsed={handleToggleCollapsed}
      onTest={handleTest}
      onToggle={handleToggle}
      onSelectAll={handleSelectAll}
      onClear={handleClear}
      onBaseUrlChange={(event) => {
        const index = Number(event.target.getAttribute("data-provider-index"));
        patchProvider(index, { baseUrl: event.target.value });
      }}
      onApiKeyChange={(event) => {
        const index = Number(event.target.getAttribute("data-provider-index"));
        patchProvider(index, { apiKey: event.target.value });
      }}
      onToggleKey={() => setShowKey((previous) => !previous)}
      onSave={handleSave}
      onDismissNotice={() => setNotice(null)}
      onReloadSaved={handleReloadSaved}
    />
  );
}