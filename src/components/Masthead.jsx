import { useState } from "react";

import { Link } from "../lib/router.jsx";
import { ArrowRightIcon } from "./Icons.jsx";

export function Brand({ tag = true }) {
  return (
    <Link to="/" className="brand">
      <img className="brand-mark" src="/brand/undux-mark-128.png" alt="" width="32" height="32" />
      <span className="brand-word">UNDUX</span>{" "}
      {tag ? <span className="brand-tag">AI</span> : null}
    </Link>
  );
}

const LANDING_LINKS = [
  { href: "#signal-path", label: "signal path" },
  { href: "#model-index", label: "model index" },
  { href: "#before-after", label: "before and after" },
  { href: "#faq", label: "FAQ" },
];

function SignedIn({ account }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSignOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await account.signOut();
    } catch (err) {
      setError(err?.message || "Sign-out did not finish.");
      setBusy(false);
    }
  }

  const email = account?.user?.email || "";
  if (!account?.configured || !email) return null;

  return (
    <div className="nav-account">
      <span className="nav-user" title={email}>
        {email}
      </span>
      <button type="button" className="text-btn text-btn--plain nav-signout" onClick={handleSignOut} disabled={busy}>
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error ? (
        <span className="nav-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function Masthead({ active = "landing", account }) {
  return (
    <header className="site-header">
      <div className="container masthead">
        <div className="masthead-left">
          <Brand />
          {active === "landing" ? (
            <nav className="nav" aria-label="On this page">
              {LANDING_LINKS.map((item) => (
                <a key={item.href} className="nav-link" href={item.href}>
                  {item.label}
                </a>
              ))}
            </nav>
          ) : (
            <nav className="nav" aria-label="Console links">
              <Link to="/" className="nav-link">
                overview
              </Link>
              <span className="nav-link nav-current" aria-current="page">
                console
              </span>
              <Link to="/setup" className="nav-link">
                setup
              </Link>
            </nav>
          )}
        </div>
        <div className="nav-actions">
          {active === "landing" ? (
            <Link to="/console" className="btn btn--quiet btn--sm">
              Open console
              <ArrowRightIcon />
            </Link>
          ) : (
            <Link to="/" className="btn btn--quiet btn--sm">
              Overview
            </Link>
          )}
          <SignedIn account={account} />
        </div>
      </div>
    </header>
  );
}
