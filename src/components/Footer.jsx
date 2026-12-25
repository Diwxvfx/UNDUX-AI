import { Link } from "../lib/router.jsx";
import { Brand } from "./Masthead.jsx";

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div className="footer-brand">
              <Brand />
            </div>
            <p className="footer-note">
              A signal desk for language models. One prompt relays through every selected working model in
              order: the first drafts an answer, each next model checks and improves it, and the last
              successful draft streams back as the final answer.
            </p>
          </div>
          <div>
            <p className="footer-col-title">Explore</p>
            <ul className="footer-links">
              <li>
                <Link to="/">Overview</Link>
              </li>
              <li>
                <Link to="/console">Console</Link>
              </li>
              <li>
                <Link to="/#signal-path">Signal path</Link>
              </li>
              <li>
                <Link to="/#faq">FAQ</Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="footer-col-title">How it runs</p>
            <p className="footer-note">
              Password and authentication are never stored by UNDUX AI or shown to anyone, and profiles and saved
              runs are scoped to your account.
            </p>
          </div>
        </div>
        <div className="footer-bottom">
          <span>UNDUX AI</span>
          <span>FastAPI, React, Vite</span>
        </div>
      </div>
    </footer>
  );
}
