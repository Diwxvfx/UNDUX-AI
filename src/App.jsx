import { useEffect, useRef, useState } from "react";

import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import { Footer } from "./components/Footer.jsx";
import { Masthead } from "./components/Masthead.jsx";
import { useAccount } from "./lib/useAccount.js";
import { Link, redirect } from "./lib/router.jsx";
import { Admin } from "./pages/Admin.jsx";
import { Console } from "./pages/Console.jsx";
import { Landing } from "./pages/Landing.jsx";
import { Login } from "./pages/Login.jsx";
import { Setup } from "./pages/Setup.jsx";

const TITLES = {
  landing: "UNDUX AI | Ask once. Every working model answers.",
  console: "Console | UNDUX AI",
  setup: "Setup | UNDUX AI",
  login: "Sign in | UNDUX AI",
  admin: "Admin | UNDUX AI",
  notfound: "Page not found | UNDUX AI",
};

function readLocation() {
  return { path: window.location.pathname, search: window.location.search, hash: window.location.hash };
}

function routeFor(path) {
  if (path === "/") return "landing";
  if (path === "/console" || path === "/console/") return "console";
  if (path === "/setup" || path === "/setup/") return "setup";
  if (path === "/login" || path === "/login/") return "login";
  return "notfound";
}

function BootGate({ label = "Checking your session…" }) {
  return (
    <div className="boot-gate" role="status" aria-live="polite">
      <span className="boot-gate-dot" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function NotFound() {
  return (
    <div className="container notfound">
      <h1 className="notfound-title">Nothing is wired at this address.</h1>
      <p className="notfound-text">
        That path is not part of UNDUX AI. The overview and the console are one click away.
      </p>
      <div className="notfound-actions">
        <Link to="/" className="btn btn--primary">
          Back to overview
        </Link>
        <Link to="/console" className="btn btn--quiet">
          Open the console
        </Link>
      </div>
    </div>
  );
}

export default function App() {
  const account = useAccount();
  const [loc, setLoc] = useState(readLocation);
  const mainRef = useRef(null);
  const lastPath = useRef(loc.path);
  const firstRender = useRef(true);

  useEffect(() => {
    const sync = () => setLoc(readLocation());
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener("undux:navigate", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
      window.removeEventListener("undux:navigate", sync);
    };
  }, []);

  const route = routeFor(loc.path);
  const isAdmin = loc.hash === "#admin";

  // The hidden admin desk lives at #admin. Everyone else must sign in before seeing the app,
  // and sign-in lands in Setup first; existing "/" and "/console" addresses still work.
  useEffect(() => {
    if (isAdmin || !account.ready) return;
    if (!account.user && route !== "login") redirect("/login");
    else if (account.user && route === "login") redirect("/setup");
  }, [isAdmin, account.ready, account.user, route]);

  useEffect(() => {
    document.title = TITLES[isAdmin ? "admin" : route];
    const pathChanged = lastPath.current !== loc.path;
    lastPath.current = loc.path;

    if (pathChanged && !firstRender.current) {
      mainRef.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    firstRender.current = false;

    if (route === "landing" && loc.hash && loc.hash !== "#admin") {
      const target = document.getElementById(decodeURIComponent(loc.hash.slice(1)));
      if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    }
  }, [route, loc.path, loc.search, loc.hash, isAdmin]);

  if (isAdmin) {
    return (
      <ErrorBoundary>
        <Admin account={account} />
      </ErrorBoundary>
    );
  }

  // Wait for Firebase before choosing a screen, so a signed-in visit to /login never flashes the form.
  if (!account.ready) {
    return (
      <ErrorBoundary>
        <BootGate />
      </ErrorBoundary>
    );
  }

  if (!account.user) {
    if (route === "login") {
      return (
        <ErrorBoundary>
          <Login account={account} />
        </ErrorBoundary>
      );
    }
    return (
      <ErrorBoundary>
        <BootGate label="Taking you to sign in…" />
      </ErrorBoundary>
    );
  }

  if (route === "login") {
    return (
      <ErrorBoundary>
        <BootGate label="Taking you to setup…" />
      </ErrorBoundary>
    );
  }

  if (route === "setup") {
    return (
      <ErrorBoundary>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <Setup account={account} mainRef={mainRef} />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <Masthead active={route === "console" ? "console" : "landing"} account={account} />
      <main id="main" ref={mainRef} tabIndex={-1} className="app-main">
        {route === "landing" && <Landing />}
        {route === "console" && <Console account={account} />}
        {route === "notfound" && <NotFound />}
      </main>
      <Footer />
    </ErrorBoundary>
  );
}
