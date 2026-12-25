import test from "node:test";
import assert from "node:assert/strict";

import { createSseDecoder } from "./sse.js";
import { renderMarkdown, escapeHtml } from "./markdown.js";
import { firebaseConfig } from "./firebase.js";
import { editorLabel, formatMs, oneLine, pad2 } from "./format.js";
import {
  friendlyAuthError,
  hasErrors,
  validateEmail,
  validateFirstName,
  validateLastName,
  validatePassword,
  validateRetypePassword,
  validateSignIn,
  validateSignUp,
} from "./validation.js";
import { DEFAULT_MODE, MODES, modeDetail, modeLabel } from "./modes.js";
import {
  ACCEPTED_IMAGE_TYPES,
  ACCEPTED_MEDIA_ACCEPT,
  ACCEPTED_MEDIA_TYPES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  MAX_MEDIA_BYTES,
  formatBytes,
  isPdfMime,
  validateImageFile,
  validateMediaFile,
} from "./files.js";
import {
  backendSupportsMulti,
  createProviderDraft,
  firstProviderBlocker,
  isEveryModelSelected,
  isSetupDraftDirty,
  legacySavePayload,
  orderedSelection,
  providerBlockers,
  providerCollapsedSummary,
  providerModels,
  providerModelsMeta,
  providerNeedsTest,
  providerSelectedIds,
  providersFromView,
  providersNeedCredentials,
  providersToSave,
  providersToSelections,
  providerTestPayload,
  setupModelsForDisplay,
  setupSaveMode,
  toggleModelId,
  validateProviderTest,
  validateSetupTest,
} from "./setup.js";

test("sse decoder handles split chunks and CRLF", () => {
  const sse = createSseDecoder();
  assert.deepEqual(sse.push('event: run\ndata: {"total":'), []);
  assert.deepEqual(sse.push('3}\n\nevent: delta\ndata: {"te'), [{ event: "run", data: { total: 3 } }]);
  const events = sse.push('xt":"hi"}\r\n\r\nevent: done\ndata: {"ok":true}\r\n\r\n');
  assert.deepEqual(events, [
    { event: "delta", data: { text: "hi" } },
    { event: "done", data: { ok: true } },
  ]);
  assert.deepEqual(sse.flush(), []);
});

test("sse decoder flushes a trailing block and ignores comments", () => {
  const sse = createSseDecoder();
  assert.deepEqual(sse.push(": keep-alive\n\nevent: done\ndata: {\"a\":1}"), []);
  assert.deepEqual(sse.flush(), [{ event: "done", data: { a: 1 } }]);
  assert.deepEqual(sse.flush(), []);
});

test("markdown escapes raw html and dangerous links", () => {
  const html = renderMarkdown(
    '<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">\n\n[click](javascript:alert(3)) [ok](https://example.com/"onmouseover="x)',
  );
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("<img"));
  // Non-http links never become anchors; they stay as inert text.
  assert.ok(!/href="[^"]*javascript:/i.test(html));
  assert.ok(html.includes("[click](javascript:alert(3))"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes('href="https://example.com/&quot;onmouseover=&quot;x"'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
});

test("markdown renders headings, lists, code, emphasis and rules", () => {
  const html = renderMarkdown(
    "# Title\n\nHello **world** and *you*.\n\n- one\n- two\n\n1. first\n2. second\n\n```js\nconst x = '<b>';\n```\n\n> quoted\n\n---\n\nUse `a*b*c` here.",
  );
  assert.ok(html.includes("<h1>Title</h1>"));
  assert.ok(html.includes("<strong>world</strong>"));
  assert.ok(html.includes("<em>you</em>"));
  assert.ok(html.includes("<ul><li>one</li><li>two</li></ul>"));
  assert.ok(html.includes("<ol><li>first</li><li>second</li></ol>"));
  assert.ok(html.includes("<pre><code>const x = &#39;&lt;b&gt;&#39;;</code></pre>"));
  assert.ok(html.includes("<blockquote>quoted</blockquote>"));
  assert.ok(html.includes("<hr>"));
  assert.ok(html.includes("<code>a*b*c</code>"));
  assert.ok(!html.includes("<em>a"));
});

test("markdown handles unclosed code fences without leaking html", () => {
  const html = renderMarkdown("```\n<b>unclosed");
  assert.ok(html.includes("<pre><code>&lt;b&gt;unclosed</code></pre>"));
  assert.equal(escapeHtml("<&>\"'"), "&lt;&amp;&gt;&quot;&#39;");
});

test("firebaseConfig stays off unless the three required values are set", () => {
  assert.equal(firebaseConfig({}), null);
  assert.equal(firebaseConfig({ VITE_FIREBASE_API_KEY: "k", VITE_FIREBASE_PROJECT_ID: "p" }), null);
  assert.deepEqual(
    firebaseConfig({
      VITE_FIREBASE_API_KEY: "k",
      VITE_FIREBASE_PROJECT_ID: "p",
      VITE_FIREBASE_APP_ID: "app",
      VITE_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com",
      VITE_FIREBASE_OTHER: "ignored",
    }),
    {
      apiKey: "k",
      authDomain: "demo.firebaseapp.com",
      projectId: "p",
      appId: "app",
    },
  );
});

test("format helpers read cleanly", () => {
  assert.equal(pad2(3), "03");
  assert.equal(formatMs(482), "482 ms");
  assert.equal(formatMs(1840), "1.8 s");
  assert.equal(formatMs(12345), "12 s");
  assert.equal(formatMs(undefined), "0 ms");
  assert.equal(oneLine("  a\n\n b  ", 10), "a b");
  assert.equal(oneLine("abcdefghij", 5), "abcd…");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
});

test("editorLabel shows the real model name and hides role-style demo ids", () => {
  const models = [
    { id: "meta/llama-3.3-70b-instruct", name: "Llama 3.3 70B Instruct" },
    { id: "demo/model-01", name: "Demo Model 01" },
  ];
  assert.equal(editorLabel(models, "meta/llama-3.3-70b-instruct"), "Llama 3.3 70B Instruct");
  assert.equal(editorLabel(models, "demo/model-01"), "Demo Model 01");
  assert.equal(editorLabel(models, "demo/editor"), "Demo editor");
  assert.equal(editorLabel(models, "unknown/model"), "unknown/model");
  assert.equal(editorLabel(models, null), "");
});

test("sign-up names and email are validated", () => {
  assert.equal(validateFirstName("  "), "Enter your first name.");
  assert.equal(validateFirstName("A".repeat(61)).length > 0, true);
  assert.equal(validateFirstName(" Asha "), "");
  assert.equal(validateLastName(""), "Enter your last name.");
  assert.equal(validateLastName("Rao"), "");
  assert.equal(validateEmail(""), "Enter your email address.");
  assert.equal(validateEmail("not-an-email"), "Enter a valid email address.");
  assert.equal(validateEmail("a@b"), "Enter a valid email address.");
  assert.equal(validateEmail(" Asha@Example.com "), "");
});

test("sign-up password policy is 8-12 chars, mixed case, number, @ only symbol", () => {
  assert.equal(validatePassword(""), "Enter a password.");
  assert.match(validatePassword("Ab1@abc"), /at least 8/);
  assert.match(validatePassword("Abcdefghij1@x"), /12 characters or fewer/);
  assert.match(validatePassword("abcdefg1@"), /uppercase/);
  assert.match(validatePassword("ABCDEFG1@"), /lowercase/);
  assert.match(validatePassword("Abcdefgh@"), /number/);
  assert.match(validatePassword("Abcdef1_"), /only letters, numbers and @/);
  assert.match(validatePassword("Abcdef1!"), /only letters, numbers and @/);
  assert.match(validatePassword("Abcdef1#"), /only letters, numbers and @/);
  assert.equal(validatePassword("Abcdef1@"), "");
  assert.equal(validatePassword("Abcdefgh1"), "");
  assert.equal(validatePassword("A1@bcdef"), "");
  assert.equal(validatePassword("Abcdefghij1@"), "");
});

test("retype password must match", () => {
  assert.equal(validateRetypePassword("Abcdef1@", ""), "Retype your password.");
  assert.equal(validateRetypePassword("Abcdef1@", "Abcdef1!"), "Passwords do not match.");
  assert.equal(validateRetypePassword("Abcdef1@", "Abcdef1@"), "");
});

test("sign-in validates email and non-empty password without the sign-up rule", () => {
  assert.deepEqual(validateSignIn({ email: "", password: "" }), {
    email: "Enter your email address.",
    password: "Enter your password.",
  });
  // Legacy passwords that break the new sign-up rule must still be able to sign in.
  assert.deepEqual(validateSignIn({ email: "a@b.co", password: "old_password!" }), {});
});

test("sign-up validation collects every field error", () => {
  const errors = validateSignUp({});
  assert.deepEqual(Object.keys(errors).sort(), ["email", "firstName", "lastName", "password", "retype"]);
  assert.equal(hasErrors(errors), true);
  assert.equal(
    hasErrors(
      validateSignUp({
        firstName: "Asha",
        lastName: "Rao",
        email: "asha@example.com",
        password: "Abcdef1@",
        retype: "Abcdef1@",
      }),
    ),
    false,
  );
  const mismatch = validateSignUp({
    firstName: "Asha",
    lastName: "Rao",
    email: "asha@example.com",
    password: "Abcdef1@",
    retype: "Abcdef1!",
  });
  assert.deepEqual(mismatch, { retype: "Passwords do not match." });
});

test("friendlyAuthError maps common Firebase codes", () => {
  assert.equal(friendlyAuthError({ code: "auth/invalid-credential" }), "Email or password is incorrect.");
  assert.equal(friendlyAuthError({ code: "auth/email-already-in-use" }), "An account already exists for this email. Sign in instead.");
  assert.equal(friendlyAuthError({ code: "auth/operation-not-allowed" }).includes("Email and password"), true);
  assert.equal(friendlyAuthError({ code: "auth/something-else", message: "Custom message" }), "Custom message");
  assert.equal(friendlyAuthError(null), "Sign-in did not finish. Try again.");
});

test("modes list Basic, Medium and Extreme with Medium as default", () => {
  assert.deepEqual(
    MODES.map((m) => m.key),
    ["basic", "medium", "extreme"],
  );
  assert.equal(DEFAULT_MODE, "medium");
  assert.equal(modeLabel("basic"), "Basic");
  assert.equal(modeLabel("extreme"), "Extreme");
  assert.equal(modeLabel("nope"), "Medium");
  assert.equal(modeDetail("extreme").key, "extreme");
  assert.match(modeDetail("extreme").detail, /deep review/);
  assert.equal(modeDetail("missing").key, "medium");
});

test("setup validation requires a full http(s) address and a key", () => {
  assert.deepEqual(validateSetupTest({ baseUrl: "", apiKey: "" }), {
    baseUrl: "Enter the provider API address.",
    apiKey: "Enter the provider API key.",
  });
  assert.deepEqual(validateSetupTest({ baseUrl: "api.example.com/v1", apiKey: "sk-test" }), {
    baseUrl: "Use a full http:// or https:// address.",
  });
  assert.equal(validateSetupTest({ baseUrl: "ftp://api.example.com/v1", apiKey: "sk-test" }).baseUrl.length > 0, true);
  assert.equal(validateSetupTest({ baseUrl: "https://user:pass@api.example.com/v1", apiKey: "sk-test" }).baseUrl.length > 0, true);
  assert.equal(validateSetupTest({ baseUrl: "https://api.example.com/v1#frag", apiKey: "sk-test" }).baseUrl.length > 0, true);
  assert.equal(validateSetupTest({ baseUrl: "https://api.example.com/v1", apiKey: "sk\nkey" }).apiKey.length > 0, true);
  assert.deepEqual(validateSetupTest({ baseUrl: " https://api.example.com/v1 ", apiKey: " sk-test " }), {});
  assert.deepEqual(validateSetupTest({ baseUrl: "http://localhost:11434/v1", apiKey: "key" }), {});
});

test("setup selection helpers keep model order and ignore unknown ids", () => {
  const models = [{ id: "a/one" }, { id: "a/two" }, { id: "a/three" }];
  assert.deepEqual(orderedSelection(models, new Set(["a/three", "unknown/x", "a/one"])), ["a/one", "a/three"]);
  assert.deepEqual(orderedSelection(models, []), []);
  assert.deepEqual(orderedSelection(null, new Set(["a/one"])), []);

  const toggled = toggleModelId(new Set(["a/one"]), "a/two");
  assert.deepEqual([...toggled].sort(), ["a/one", "a/two"]);
  const removed = toggleModelId(toggled, "a/one");
  assert.deepEqual([...removed], ["a/two"]);
  assert.deepEqual([...toggled].sort(), ["a/one", "a/two"]);

  assert.equal(isEveryModelSelected(models, new Set(["a/one", "a/two", "a/three"])), true);
  assert.equal(isEveryModelSelected(models, new Set(["a/one"])), false);
  assert.equal(isEveryModelSelected([], new Set()), false);
});

test("setup models show a fresh test, but never stale saved models while editing", () => {
  const saved = {
    configured: true,
    base_url: "https://saved.example/v1",
    models: [
      { id: "a/one" },
      { id: "a/two" },
      { id: "a/three" },
    ],
  };
  const fresh = { baseUrl: "https://fresh.example/v1", models: [{ id: "b/one" }, { id: "b/two" }] };

  // Unchanged draft: the saved models are a legitimate fallback.
  assert.deepEqual(
    setupModelsForDisplay({ tested: null, saved, baseUrl: "https://saved.example/v1", apiKey: "" }).map((m) => m.id),
    ["a/one", "a/two", "a/three"],
  );
  // A typed key is a new credential: saved models must disappear until TEST.
  assert.deepEqual(
    setupModelsForDisplay({ tested: null, saved, baseUrl: "https://saved.example/v1", apiKey: "sk-new" }),
    [],
  );
  // A changed address is also a new draft, even with the saved key placeholder.
  assert.deepEqual(
    setupModelsForDisplay({ tested: null, saved, baseUrl: "https://other.example/v1", apiKey: "" }),
    [],
  );
  // Trailing slash is not a different address.
  assert.deepEqual(
    setupModelsForDisplay({ tested: null, saved, baseUrl: "https://saved.example/v1/", apiKey: "" }).map((m) => m.id),
    ["a/one", "a/two", "a/three"],
  );
  // A fresh test wins over the saved catalog.
  assert.deepEqual(
    setupModelsForDisplay({ tested: fresh, saved, baseUrl: "https://fresh.example/v1", apiKey: "sk-new" }).map((m) => m.id),
    ["b/one", "b/two"],
  );
  assert.equal(isSetupDraftDirty({ tested: fresh, saved, baseUrl: "https://fresh.example/v1", apiKey: "sk-new" }), false);
  assert.equal(isSetupDraftDirty({ tested: null, saved, baseUrl: "https://saved.example/v1", apiKey: "" }), false);
  assert.equal(isSetupDraftDirty({ tested: null, saved, baseUrl: "https://saved.example/v1", apiKey: "sk-new" }), true);
  assert.equal(isSetupDraftDirty({ tested: null, saved, baseUrl: "https://other.example/v1", apiKey: "" }), true);
  assert.equal(isSetupDraftDirty({ tested: null, saved: { configured: false }, baseUrl: "", apiKey: "" }), false);
});

test("setup save mode chooses fresh credentials, saved selection, or waits for a test", () => {
  const saved = { configured: true, base_url: "https://saved.example/v1" };
  assert.equal(setupSaveMode({ tested: { apiKey: "new" }, saved, baseUrl: "x", apiKey: "" }), "new");
  assert.equal(setupSaveMode({ tested: null, saved, baseUrl: "https://saved.example/v1/", apiKey: "" }), "selection");
  assert.equal(setupSaveMode({ tested: null, saved: null, baseUrl: "https://saved.example/v1", apiKey: "" }), "blocked");
  assert.equal(setupSaveMode({ tested: null, saved, baseUrl: "https://saved.example/v1", apiKey: "new-key" }), "blocked");
  assert.equal(setupSaveMode({ tested: null, saved, baseUrl: "https://other.example/v1", apiKey: "" }), "blocked");
  assert.equal(setupSaveMode({ tested: null, saved: { configured: false }, baseUrl: "", apiKey: "" }), "blocked");
});

test("image validation enforces type, size and count", () => {
  assert.match(validateImageFile(null), /Choose an image/);
  assert.match(validateImageFile({ type: "image/gif", size: 10 }), /PNG, JPEG and WebP/);
  assert.match(validateImageFile({ type: "image/png", size: MAX_IMAGE_BYTES + 1 }), /5 MB or smaller/);
  assert.match(validateImageFile({ type: "image/png", size: 0 }), /empty/);
  assert.equal(validateImageFile({ type: "image/png", size: 1024 }), "");
  assert.equal(validateImageFile({ type: "image/webp", size: 1024 }, MAX_IMAGES - 1), "");
  assert.match(validateImageFile({ type: "image/jpeg", size: 1024 }, MAX_IMAGES), /at most 4/);
  assert.deepEqual(ACCEPTED_IMAGE_TYPES, ["image/png", "image/jpeg", "image/webp"]);
});

test("media validation accepts PDF documents alongside images, video and audio", () => {
  assert.ok(ACCEPTED_MEDIA_TYPES.includes("application/pdf"));
  assert.ok(ACCEPTED_MEDIA_ACCEPT.includes("application/pdf"));
  assert.ok(ACCEPTED_MEDIA_ACCEPT.includes(".pdf"));
  assert.equal(isPdfMime("application/pdf"), true);
  assert.equal(isPdfMime("APPLICATION/PDF"), true);
  assert.equal(isPdfMime("image/png"), false);
  assert.equal(validateMediaFile({ name: "report.pdf", type: "application/pdf", size: 2048 }), "");
  assert.equal(validateMediaFile({ name: "report.PDF", type: "", size: 2048 }), "");
  assert.equal(validateMediaFile({ name: "diagram.png", type: "image/png", size: 2048 }), "");
  assert.match(validateMediaFile({ name: "notes.txt", type: "text/plain", size: 10 }), /PDF documents/);
  assert.match(validateMediaFile({ name: "big.pdf", type: "application/pdf", size: MAX_MEDIA_BYTES + 1 }), /12 MB/);
  assert.match(validateMediaFile({ name: "empty.pdf", type: "application/pdf", size: 0 }), /empty/);
  assert.match(validateMediaFile({ name: "extra.pdf", type: "application/pdf", size: 10 }, MAX_IMAGES), /at most 4/);
  assert.match(validateMediaFile(null), /Choose a PDF/);
});

test("multi-provider drafts map the server view without keys", () => {
  const view = {
    configured: true,
    providers: [
      {
        key_id: "keyalice01",
        provider_label: "Alice",
        base_url: "https://alice.example/v1",
        models: [{ id: "a/one", name: "Alpha One" }],
        selected_model_ids: ["a/one"],
      },
      {
        key_id: "keybob0001",
        provider_label: "Bob",
        base_url: "https://bob.example/v1",
        models: [{ id: "b/one" }],
        selected_model_ids: [],
      },
    ],
  };
  const providers = providersFromView(view);
  assert.equal(providers.length, 2);
  assert.equal(providers[0].keyId, "keyalice01");
  assert.equal(providers[0].apiKey, "");
  assert.deepEqual([...providers[0].selected], ["a/one"]);
  assert.equal(providers[1].savedModels[0].id, "b/one");
  assert.deepEqual([...providers[1].selected], []);
  assert.equal(providerNeedsTest(providers[0]), false);
  assert.equal(providerNeedsTest(providers[1]), false);
  assert.deepEqual(providerModels(providers[1]).map((m) => m.id), ["b/one"]);
  assert.equal(providerSelectedIds(providers[1]).length, 0);
  assert.equal(providers[0].collapsed, false, "the first saved provider starts open");
  assert.equal(providers[1].collapsed, true, "later saved providers start minimized");
  assert.equal(backendSupportsMulti(view), true);
  assert.equal(backendSupportsMulti({ configured: false }), false);
});

test("multi-provider test payloads use the stored key only when nothing changed", () => {
  const [saved] = providersFromView({
    configured: true,
    providers: [
      {
        key_id: "keyalice01",
        provider_label: "Alice",
        base_url: "https://alice.example/v1",
        models: [{ id: "a/one" }],
        selected_model_ids: ["a/one"],
      },
    ],
  });

  assert.deepEqual(providerTestPayload(saved), { key_id: "keyalice01" });
  assert.deepEqual(validateProviderTest(saved), {});

  const changed = { ...saved, baseUrl: "https://alice.example/v2/" };
  assert.equal(providerNeedsTest(changed), true);
  assert.deepEqual(providerTestPayload(changed), {
    base_url: "https://alice.example/v2",
    api_key: "",
  });
  assert.equal(validateProviderTest(changed).apiKey, "Enter the provider API key to test this provider.");

  const fresh = { ...saved, keyId: null, baseUrl: "https://new.example/v1", apiKey: "new-key" };
  assert.equal(providerNeedsTest(fresh), true);
  assert.deepEqual(providerTestPayload(fresh), {
    base_url: "https://new.example/v1",
    api_key: "new-key",
  });
  assert.deepEqual(validateProviderTest(fresh), {});
});

test("multi-provider saves only send keys for new or changed providers", () => {
  const [saved] = providersFromView({
    configured: true,
    providers: [
      {
        key_id: "keyalice01",
        provider_label: "Alice",
        base_url: "https://alice.example/v1",
        models: [{ id: "a/one" }, { id: "a/two" }],
        selected_model_ids: ["a/two"],
      },
    ],
  });
  const payload = providersToSave([saved]);
  assert.equal(payload.length, 1);
  assert.equal(payload[0].key_id, "keyalice01");
  assert.equal(payload[0].base_url, "https://alice.example/v1");
  assert.equal(payload[0].api_key, undefined);
  assert.deepEqual(payload[0].model_ids, ["a/two"]);

  const fresh = {
    ...createProviderDraft(),
    baseUrl: "https://bob.example/v1",
    apiKey: "bob-key",
    testedDraft: true,
    tested: { models: [{ id: "b/one" }] },
    selected: new Set(["b/one"]),
  };
  const savedPayload = providersToSave([saved, fresh]);
  assert.equal(savedPayload[1].key_id.length > 0, true);
  assert.equal(savedPayload[1].api_key, "bob-key");
  assert.deepEqual(savedPayload[1].model_ids, ["b/one"]);
  assert.deepEqual(providersToSelections([saved, fresh])[0], {
    key_id: "keyalice01",
    model_ids: ["a/two"],
  });
  assert.equal(providersNeedCredentials([saved]), false);
  assert.equal(providersNeedCredentials([saved, fresh]), true);
  assert.equal(firstProviderBlocker([saved]), null);
  assert.match(firstProviderBlocker([{ ...saved, selected: new Set() }]), /Provider 1 \(Alice\): tick at least one model/);
  assert.match(firstProviderBlocker([createProviderDraft()]), /Provider 1: press TEST before saving/);
  assert.equal(
    firstProviderBlocker([{ ...saved, label: "Provider 1", selected: new Set() }]),
    "Provider 1: tick at least one model before saving.",
  );
  assert.match(firstProviderBlocker([]), /Add at least one provider key/);
});

test("minimized provider summary and blocked-provider expansion targets", () => {
  const saved = {
    keyId: "keyalice01",
    label: "Alice",
    baseUrl: "https://alice.example/v1",
    apiKey: "",
    savedBaseUrl: "https://alice.example/v1",
    savedModels: [{ id: "a/one" }, { id: "a/two" }],
    savedSelected: ["a/one", "a/two"],
    selected: new Set(["a/one", "a/two"]),
    testedDraft: false,
    tested: null,
    testing: false,
    error: "",
    fieldErrors: {},
    collapsed: true,
  };
  assert.equal(providerCollapsedSummary(saved), "Alice · 2 models · 2 selected · ready");
  assert.equal(
    providerCollapsedSummary({ ...saved, selected: new Set() }),
    "Alice · 2 models · 0 selected · no models ticked",
  );
  assert.equal(providerCollapsedSummary(createProviderDraft()), "New provider · 0 models · 0 selected · needs TEST");
  assert.equal(
    providerModelsMeta({ ...saved, selected: new Set() }),
    "2 working models · 0 selected",
  );
  const freshTested = {
    ...createProviderDraft(),
    keyId: null,
    baseUrl: "https://new.example/v1",
    apiKey: "new-key",
    label: "New Provider",
    testedDraft: true,
    tested: { models: [{ id: "n/one" }, { id: "n/two" }] },
    selected: new Set(["n/one"]),
  };
  assert.equal(providerModelsMeta(freshTested), "2 working models found — 1 selected.");
  assert.equal(providerCollapsedSummary(freshTested), "New Provider · 2 models · 1 selected · ready");
  assert.equal(providerCollapsedSummary({ ...freshTested, selected: new Set() }), "New Provider · 2 models · 0 selected · no models ticked");
  assert.equal(providerCollapsedSummary({ ...saved, testing: true }), "Alice · 2 models · 2 selected · testing…");
  assert.equal(
    providerCollapsedSummary({ ...saved, selected: new Set(), testing: false, error: "Key rejected." }),
    "Alice · 2 models · 0 selected · Key rejected.",
  );

  const needsTest = createProviderDraft();
  const needsModels = { ...saved, selected: new Set() };
  assert.deepEqual(providerBlockers([needsTest, saved, needsModels]), [
    { index: 0, reason: "test" },
    { index: 2, reason: "select" },
  ]);
  assert.deepEqual(providerBlockers([saved]), []);
  assert.match(firstProviderBlocker([saved, needsTest, needsModels]), /Provider 2: press TEST before saving/);
});

test("an older single-provider setup view still loads, tests and saves one key", () => {
  const view = {
    configured: true,
    base_url: "https://old.example/v1",
    provider_label: "Old Provider",
    models: [{ id: "m1" }, { id: "m2" }],
    selected_model_ids: ["m1"],
  };
  assert.equal(backendSupportsMulti(view), false);
  const [legacy] = providersFromView(view);
  assert.equal(legacy.keyId, null);
  assert.equal(legacy.legacy, true);
  assert.equal(legacy.apiKey, "");
  assert.equal(legacy.collapsed, false);
  assert.equal(providerNeedsTest(legacy), true);
  assert.equal(providerModels(legacy).length, 0, "a legacy saved key must be re-entered and tested");
  assert.match(providerModelsMeta(legacy), /paste its key and press TEST/);
  assert.deepEqual(providerTestPayload(legacy), { base_url: "https://old.example/v1", api_key: "" });
  assert.equal(validateProviderTest(legacy).apiKey, "Enter the provider API key to test this provider.");

  // After TEST succeeds, the tested models can be ticked and saved with the legacy shape.
  const tested = {
    ...legacy,
    apiKey: "old-key",
    testedDraft: true,
    tested: { baseUrl: "https://old.example/v1", models: [{ id: "m1" }, { id: "m2" }] },
    selected: new Set(["m2"]),
  };
  assert.equal(providerModels(tested).length, 2);
  assert.deepEqual(legacySavePayload(tested), {
    base_url: "https://old.example/v1",
    api_key: "old-key",
    model_ids: ["m2"],
  });
});
