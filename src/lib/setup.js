// Pure helpers for the provider setup page. Kept dependency-free so the
// node test runner can cover validation and selection rules.

export function trimSlash(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

export function setupModelsForDisplay({ tested, saved, baseUrl, apiKey }) {
  if (tested) return Array.isArray(tested.models) ? tested.models : [];
  if (!saved?.configured) return [];
  // A saved setup is only the fallback for an unchanged draft. As soon as the
  // user types a new key or address, hide it: showing it would look like the
  // new credential was already tested and produced that model list.
  if (String(apiKey || "").trim()) return [];
  if (trimSlash(baseUrl) !== trimSlash(saved.base_url)) return [];
  return Array.isArray(saved.models) ? saved.models : [];
}

export function isSetupDraftDirty({ tested, saved, baseUrl, apiKey }) {
  if (tested) return false;
  if (!saved?.configured) return false;
  if (String(apiKey || "").trim()) return true;
  return trimSlash(baseUrl) !== trimSlash(saved.base_url);
}

export function validateSetupTest({ baseUrl, apiKey }) {
  const errors = {};
  const url = String(baseUrl || "").trim();
  const key = String(apiKey || "").trim();

  if (!url) {
    errors.baseUrl = "Enter the provider API address.";
  } else if (url.length > 512) {
    errors.baseUrl = "The API address is too long.";
  } else {
    let parsed = null;
    if (/^https?:\/\/[^/\s?#]+/i.test(url)) {
      try {
        parsed = new URL(url);
      } catch {
        parsed = null;
      }
    }
    if (!parsed) {
      errors.baseUrl = "Use a full http:// or https:// address.";
    } else if (parsed.username || parsed.password) {
      errors.baseUrl = "Remove the username or password from the API address.";
    } else if (parsed.hash) {
      errors.baseUrl = "Remove the fragment from the API address.";
    }
  }

  if (!key) {
    errors.apiKey = "Enter the provider API key.";
  } else if (key.length > 4096) {
    errors.apiKey = "The API key is too long.";
  } else if (/[\u0000-\u001f\u007f]/.test(key)) {
    errors.apiKey = "The API key contains invalid characters.";
  }

  return errors;
}

export function orderedSelection(models, selected) {
  const wanted = selected instanceof Set ? selected : new Set(Array.isArray(selected) ? selected : []);
  const out = [];
  for (const model of Array.isArray(models) ? models : []) {
    const id = typeof model?.id === "string" ? model.id : "";
    if (id && wanted.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

export function toggleModelId(selected, id) {
  const next = new Set(selected instanceof Set ? selected : []);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function isEveryModelSelected(models, selected) {
  const list = Array.isArray(models) ? models : [];
  if (list.length === 0) return false;
  const wanted = selected instanceof Set ? selected : new Set(Array.isArray(selected) ? selected : []);
  return list.every((model) => model?.id && wanted.has(model.id));
}

/**
 * "new" saves the freshly tested credentials with the chosen models,
 * "selection" updates the model choice on the already-saved provider without a
 * key, and "blocked" means the address or key must be tested before saving.
 */
export function setupSaveMode({ tested, saved, baseUrl, apiKey }) {
  if (tested) return "new";
  if (!saved?.configured) return "blocked";
  if (String(apiKey || "").trim()) return "blocked";
  if (trimSlash(baseUrl) !== trimSlash(saved.base_url)) return "blocked";
  return "selection";
}

// ------------------------------------------------------------------ multi-provider setup

let keySequence = 0;

/** A fresh local id for a key the user is adding; the backend keeps it stable. */
export function newProviderKeyId() {
  keySequence += 1;
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID().replace(/-/g, "").slice(0, 32);
    }
  } catch {
    /* fall through to the deterministic id below */
  }
  return `newkey${Date.now().toString(36)}${keySequence.toString(36)}`.slice(0, 32);
}

/** Turn the server's setup view into editable provider drafts (no key material). */
export function providersFromView(view) {
  if (!view?.configured) return [];
  const list = Array.isArray(view.providers) ? view.providers : null;
  if (!list) {
    // Older backend: GET /api/setup has no `providers` array, only the legacy
    // single-provider fields. Synthesize one draft from them so the page still
    // works (the key itself must be re-entered and re-tested — it is never sent back).
    if (!view.base_url && !Array.isArray(view.models)) return [];
    return [
      {
        keyId: null,
        baseUrl: view.base_url || "",
        apiKey: "",
        label: view.provider_label || "",
        savedBaseUrl: view.base_url || "",
        savedModels: Array.isArray(view.models) ? view.models : [],
        savedSelected: Array.isArray(view.selected_model_ids) ? view.selected_model_ids : [],
        selected: new Set(Array.isArray(view.selected_model_ids) ? view.selected_model_ids : []),
        testedDraft: false,
        tested: null,
        testing: false,
        error: "",
        fieldErrors: {},
        collapsed: false,
        legacy: true,
      },
    ];
  }
  return list.map((provider, index) => ({
    keyId: provider.key_id || null,
    baseUrl: provider.base_url || "",
    apiKey: "",
    label: provider.provider_label || "",
    savedBaseUrl: provider.base_url || "",
    savedModels: Array.isArray(provider.models) ? provider.models : [],
    savedSelected: Array.isArray(provider.selected_model_ids) ? provider.selected_model_ids : [],
    selected: new Set(Array.isArray(provider.selected_model_ids) ? provider.selected_model_ids : []),
    testedDraft: false,
    tested: null,
    testing: false,
    error: "",
    fieldErrors: {},
    // First saved key starts open; the rest start minimized to keep the page compact.
    collapsed: index > 0,
  }));
}

/**
 * True when the backend behind `GET /api/setup` understands multiple provider
 * keys (its response carries a `providers` array, even when empty). An older
 * backend returns only the legacy single-provider fields.
 */
export function backendSupportsMulti(view) {
  return Array.isArray(view?.providers);
}

export function createProviderDraft() {
  return {
    keyId: null,
    baseUrl: "",
    apiKey: "",
    label: "",
    savedBaseUrl: "",
    savedModels: [],
    savedSelected: [],
    selected: new Set(),
    testedDraft: false,
    tested: null,
    testing: false,
    error: "",
    fieldErrors: {},
    collapsed: false,
  };
}

/** True when this provider needs a fresh test before it can be saved. */
export function providerNeedsTest(provider) {
  if (!provider.keyId) return true;
  if (String(provider.apiKey || "").trim()) return true;
  return trimSlash(provider.baseUrl) !== trimSlash(provider.savedBaseUrl || "");
}

/** Models this provider can currently show: a fresh test result, or the saved list. */
export function providerModels(provider) {
  if (provider.testedDraft && provider.tested) {
    return Array.isArray(provider.tested.models) ? provider.tested.models : [];
  }
  if (provider.keyId && !providerNeedsTest(provider)) return provider.savedModels;
  return [];
}

export function providerSelectedIds(provider) {
  return orderedSelection(providerModels(provider), provider.selected);
}

export function providerModelCount(provider) {
  return providerModels(provider).length;
}

export function providerSelectedCount(provider) {
  return providerSelectedIds(provider).length;
}

export function providerModelsMeta(provider) {
  if (provider.testing) return "Testing this provider and every model it lists…";
  if (provider.error) return provider.error;
  if (!provider.keyId && provider.legacy) return "Saved provider — paste its key and press TEST to check it here.";
  const models = providerModels(provider);
  if (models.length === 0) {
    if (!provider.keyId) return "New provider — press TEST to find its models.";
    if (providerNeedsTest(provider)) return "Address or key changed — press TEST to re-check.";
    return "No working models saved yet — press TEST to check this provider.";
  }
  const count = models.length;
  const selected = providerSelectedCount(provider);
  if (!provider.keyId && provider.testedDraft) {
    return `${count} working ${count === 1 ? "model" : "models"} found — ${selected} selected.`;
  }
  return `${count} working ${count === 1 ? "model" : "models"} · ${selected} selected`;
}

/** One-line summary shown while a provider card is minimized. */
export function providerCollapsedSummary(provider) {
  const models = providerModels(provider);
  const count = models.length;
  const selected = providerSelectedIds(provider).length;
  const host = provider.label || "New provider";
  const status = provider.testing
    ? "testing…"
    : provider.error
      ? provider.error
      : count === 0
        ? "needs TEST"
        : selected === 0
          ? "no models ticked"
          : "ready";
  return `${host} · ${count} ${count === 1 ? "model" : "models"} · ${selected} selected · ${status}`;
}

/**
 * Legacy single-provider save payload, used only when the running backend
 * predates multiple provider keys. The current backend accepts this shape too.
 */
export function legacySavePayload(provider) {
  return {
    base_url: trimSlash(provider.baseUrl),
    api_key: String(provider.apiKey || "").trim(),
    model_ids: providerSelectedIds(provider),
  };
}

export function validateProviderTest(provider) {
  const errors = {};
  const url = trimSlash(provider.baseUrl);
  if (!url) {
    errors.baseUrl = "Enter the provider API address.";
  } else if (!/^https?:\/\//i.test(url)) {
    errors.baseUrl = "Use a full http:// or https:// address.";
  }
  const key = String(provider.apiKey || "").trim();
  if (providerNeedsTest(provider) && !key) {
    errors.apiKey = "Enter the provider API key to test this provider.";
  }
  return errors;
}

/** Send the stored key id when the saved credentials need no re-test. */
export function providerTestPayload(provider) {
  if (
    provider.keyId &&
    !provider.apiKey.trim() &&
    trimSlash(provider.baseUrl) === trimSlash(provider.savedBaseUrl || "")
  ) {
    return { key_id: provider.keyId };
  }
  return { base_url: trimSlash(provider.baseUrl), api_key: provider.apiKey.trim() };
}

/** Build the full /api/setup payload; api_key is only sent for new or changed keys. */
export function providersToSave(providers) {
  return providers.map((provider) => {
    const entry = {
      key_id: provider.keyId || newProviderKeyId(),
      base_url: trimSlash(provider.baseUrl),
      model_ids: providerSelectedIds(provider),
    };
    const key = String(provider.apiKey || "").trim();
    if (key) entry.api_key = key;
    return entry;
  });
}

/** Selection-only payload for /api/setup/selection. */
export function providersToSelections(providers) {
  return providers.map((provider) => ({
    key_id: provider.keyId,
    model_ids: providerSelectedIds(provider),
  }));
}

export function providersNeedCredentials(providers) {
  return providers.some((provider) => providerNeedsTest(provider));
}

export function providersHaveSelections(providers) {
  return providers.length > 0 && providers.every((provider) => providerSelectedCount(provider) > 0);
}

/** Providers that still need a TEST or a ticked model before saving. */
export function providerBlockers(providers) {
  const out = [];
  for (let index = 0; index < providers.length; index += 1) {
    const provider = providers[index];
    if (providerModels(provider).length === 0) out.push({ index, reason: "test" });
    else if (providerSelectedCount(provider) === 0) out.push({ index, reason: "select" });
  }
  return out;
}

function providerBlockerLabel(provider, index) {
  const fallback = `Provider ${index + 1}`;
  const name = provider.label || provider.tested?.providerLabel || "";
  if (name && name !== fallback) return `${fallback} (${name})`;
  return fallback;
}

export function firstProviderBlocker(providers) {
  if (providers.length === 0) return "Add at least one provider key before saving.";
  const blocker = providerBlockers(providers)[0];
  if (!blocker) return null;
  const label = providerBlockerLabel(providers[blocker.index], blocker.index);
  if (blocker.reason === "test") return `${label}: press TEST before saving so its models are known.`;
  return `${label}: tick at least one model before saving.`;
}
