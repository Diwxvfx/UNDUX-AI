import { useEffect, useState } from "react";

import { ArrowRightIcon, EyeIcon, EyeOffIcon } from "../components/Icons.jsx";
import { navigate } from "../lib/router.jsx";
import { hasErrors, PASSWORD_RULES, validateSignIn, validateSignUp } from "../lib/validation.js";

const EMPTY = { firstName: "", lastName: "", email: "", password: "", retype: "" };

const STEPS = [
  { num: "01", title: "You ask once", text: "Write one prompt and attach PDFs, images, video or audio when it helps." },
  {
    num: "02",
    title: "Models relay in order",
    text: "The first selected model drafts an answer; each next model checks and improves it in turn.",
  },
  {
    num: "03",
    title: "Every step is checked",
    text: "Each model reviews the previous draft against your question, fixing errors and filling gaps — never pasted together from parallel guesses.",
  },
  { num: "04", title: "One final answer", text: "The last successful draft streams back as one clean, structured answer you can read, copy and act on." },
];

function Field({ id, label, error, hint, hintId, children }) {
  const describedBy = [error ? `${id}-error` : "", hintId || (hint ? `${id}-hint` : "")].filter(Boolean).join(" ");
  return (
    <div className="field" data-invalid={error ? "true" : "false"}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {typeof children === "function" ? children(describedBy || undefined) : children}
      {hint ? (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Login({ account }) {
  const [view, setView] = useState("signin");
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showRetype, setShowRetype] = useState(false);

  const configured = account.configured;

  useEffect(() => {
    if (account.ready && account.user) navigate("/setup");
  }, [account.ready, account.user]);

  function switchView(next) {
    if (busy || next === view) return;
    setView(next);
    setErrors({});
    setFormError("");
    setShowPassword(false);
    setShowRetype(false);
    setValues((prev) => ({ ...prev, password: "", retype: "" }));
  }

  function update(field) {
    return (event) => {
      const value = event.target.value;
      setValues((prev) => ({ ...prev, [field]: value }));
      if (errors[field]) setErrors((prev) => ({ ...prev, [field]: "" }));
      if (formError) setFormError("");
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy || !configured) return;
    const nextErrors = view === "signin" ? validateSignIn(values) : validateSignUp(values);
    setErrors(nextErrors);
    if (hasErrors(nextErrors)) return;

    setBusy(true);
    setFormError("");
    try {
      if (view === "signin") {
        await account.signIn(values.email, values.password);
      } else {
        await account.signUp({
          firstName: values.firstName,
          lastName: values.lastName,
          email: values.email,
          password: values.password,
        });
      }
      // After login or sign-up, users land in Setup first; it is never the admin UI.
      navigate("/setup");
    } catch (err) {
      setFormError(err?.message || "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  const signup = view === "signup";
  const submitLabel = busy ? (signup ? "Creating account…" : "Signing in…") : signup ? "Create account" : "Sign in";

  return (
    <div className="login-page">
      <aside className="login-story" aria-label="About UNDUX AI">
        <div className="login-story-inner">
          <div className="login-brand">
            <span className="login-mark">
              <img src="/brand/undux-mark-128.png" alt="" width="40" height="40" />
            </span>
            <span className="login-brand-word">
              UNDUX <span className="login-brand-tag">AI</span>
            </span>
          </div>

          <div className="login-story-body">
            <p className="login-kicker">UNDUX AI</p>
            <h1 className="login-headline">
              One prompt.
              <br />
              Checked by every AI.
              <br />
              <span className="login-headline-accent">One clear answer.</span>
            </h1>
            <p className="login-lede">
              Ask once. Your prompt passes through each selected model in turn — 1, 2, 3, 4, 5 — and every
              model checks and improves the previous draft until the last successful draft streams as your final
              answer.
            </p>
            <ol className="login-steps">
              {STEPS.map((step) => (
                <li key={step.num} className="login-step">
                  <span className="login-step-num" aria-hidden="true">
                    {step.num}
                  </span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <p className="login-story-foot">Basic, Medium and Extreme modes · PDF and media attachments · Sequential relay</p>
        </div>
      </aside>

      <main className="login-panel" id="main">
        <div className="auth-card">
          <header className="auth-head">
            <p className="auth-kicker">{signup ? "new account" : "welcome back"}</p>
            <h2 className="auth-title">{signup ? "Create your account" : "Sign in to UNDUX AI"}</h2>
            {!signup && (
              <p className="auth-sub">Use the email and password you signed up with.</p>
            )}
          </header>

          <div className="auth-tabs" role="group" aria-label="Choose sign in or sign up">
            <button
              type="button"
              className="auth-tab"
              data-active={!signup ? "true" : "false"}
              aria-pressed={!signup}
              onClick={() => switchView("signin")}
              disabled={busy}
            >
              Sign in
            </button>
            <button
              type="button"
              className="auth-tab"
              data-active={signup ? "true" : "false"}
              aria-pressed={signup}
              onClick={() => switchView("signup")}
              disabled={busy}
            >
              Sign up
            </button>
          </div>

          {!configured ? (
            <div className="form-error" role="alert">
              Sign-in is not configured on this build. Add the <code>VITE_FIREBASE_*</code> values to{" "}
              <code>frontend/.env.local</code> and restart the frontend.
            </div>
          ) : null}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {signup ? (
              <div className="field-row">
                <Field id="signup-first" label="First name" error={errors.firstName}>
                  {(describedBy) => (
                    <input
                      id="signup-first"
                      className="field-input"
                      type="text"
                      autoComplete="given-name"
                      value={values.firstName}
                      onChange={update("firstName")}
                      aria-invalid={errors.firstName ? "true" : "false"}
                      aria-describedby={describedBy}
                      maxLength={60}
                      disabled={busy || !configured}
                      required
                    />
                  )}
                </Field>
                <Field id="signup-last" label="Last name" error={errors.lastName}>
                  {(describedBy) => (
                    <input
                      id="signup-last"
                      className="field-input"
                      type="text"
                      autoComplete="family-name"
                      value={values.lastName}
                      onChange={update("lastName")}
                      aria-invalid={errors.lastName ? "true" : "false"}
                      aria-describedby={describedBy}
                      maxLength={60}
                      disabled={busy || !configured}
                      required
                    />
                  )}
                </Field>
              </div>
            ) : null}

            <Field id="auth-email" label="Email" error={errors.email}>
              {(describedBy) => (
                <input
                  id="auth-email"
                  className="field-input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck="false"
                  value={values.email}
                  onChange={update("email")}
                  aria-invalid={errors.email ? "true" : "false"}
                  aria-describedby={describedBy}
                  maxLength={254}
                  disabled={busy || !configured}
                  required
                />
              )}
            </Field>

            <Field id="auth-password" label="Password" error={errors.password}>
              {(describedBy) => (
                <div className="password-field">
                  <input
                    id="auth-password"
                    className="field-input field-input--password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={signup ? "new-password" : "current-password"}
                    value={values.password}
                    onChange={update("password")}
                    aria-invalid={errors.password ? "true" : "false"}
                    aria-describedby={[describedBy, signup ? "password-rules" : ""].filter(Boolean).join(" ") || undefined}
                    maxLength={signup ? 12 : 128}
                    disabled={busy || !configured}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    disabled={busy || !configured}
                  >
                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                </div>
              )}
            </Field>

            {signup ? (
              <>
                <ul className="password-rules" id="password-rules" aria-label="Password rules">
                  {PASSWORD_RULES.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
                <Field id="signup-retype" label="Retype password" error={errors.retype}>
                  {(describedBy) => (
                    <div className="password-field">
                      <input
                        id="signup-retype"
                        className="field-input field-input--password"
                        type={showRetype ? "text" : "password"}
                        autoComplete="new-password"
                        value={values.retype}
                        onChange={update("retype")}
                        aria-invalid={errors.retype ? "true" : "false"}
                        aria-describedby={describedBy}
                        maxLength={12}
                        disabled={busy || !configured}
                        required
                      />
                      <button
                        type="button"
                        className="password-toggle"
                        onClick={() => setShowRetype((prev) => !prev)}
                        aria-label={showRetype ? "Hide retyped password" : "Show retyped password"}
                        aria-pressed={showRetype}
                        disabled={busy || !configured}
                      >
                        {showRetype ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  )}
                </Field>
              </>
            ) : null}

            {formError ? (
              <div className="form-error" role="alert">
                {formError}
              </div>
            ) : null}

            <button type="submit" className="btn btn--primary auth-submit" disabled={busy || !configured}>
              {submitLabel}
              <ArrowRightIcon />
            </button>
          </form>

          <p className="auth-privacy">
            Password and authentication are never stored by UNDUX AI or shown to anyone.
          </p>
        </div>
      </main>
    </div>
  );
}
