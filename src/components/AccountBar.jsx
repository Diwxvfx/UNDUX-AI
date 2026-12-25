import { useState } from "react";

export function AccountBar({ account }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!account?.configured) return null;
  const { user, ready, signOut } = account;

  async function handleSignOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await signOut();
    } catch (err) {
      setError(err?.message || "Sign-out did not finish.");
      setBusy(false);
    }
  }

  return (
    <div className="account" role="group" aria-label="Account">
      {user ? (
        <>
          <p className="account-line">
            <span className="account-kicker">signed in as</span>{" "}
            <span className="account-email" title={user.email || user.uid}>
              {user.email || user.uid}
            </span>
          </p>
          <button type="button" className="text-btn text-btn--plain" onClick={handleSignOut} disabled={busy}>
            {busy ? "Signing out…" : "Sign out"}
          </button>
        </>
      ) : (
        <p className="account-line">
          <span className="account-kicker">{ready ? "signed out" : "checking session"}</span>
        </p>
      )}
      {error ? (
        <p className="account-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
