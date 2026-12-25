import { useState } from "react";

import { useCatalog } from "../lib/useCatalog.js";
import { Link } from "../lib/router.jsx";
import { HeroPanel } from "../components/HeroPanel.jsx";
import { ModelTable } from "../components/ModelTable.jsx";
import { ArrowRightIcon } from "../components/Icons.jsx";

const STEPS = [
  {
    title: "Connect your provider keys",
    text: "Add any number of OpenAI-compatible provider keys. Each key stays encrypted on the server, out of the browser.",
  },
  {
    title: "List text chat models",
    text: "Each key's live catalog is pulled and only text chat models are kept. Nothing is hardcoded.",
  },
  {
    title: "Relay the prompt in order",
    text: "Your prompt streams through the selected models one after another in console order, inside a per-model timeout and a total relay budget. The first model drafts; each next model checks and improves the previous draft.",
  },
  {
    title: "Check and improve at every step",
    text: "Each model reviews the draft against your original question and any attached PDF, image, video or audio, fixing mistakes and filling gaps before passing a complete improved answer on.",
  },
  {
    title: "Stream the final answer",
    text: "The last successful draft is your final answer. A model that fails, times out, refuses or returns nothing is marked on its port, the previous draft is kept, and the relay moves on to the next model.",
  },
];

const REPLIES = [
  "Just put sessions in Redis with a one-day expiry. It is the standard answer.",
  "Store sessions in Postgres. One table, and you delete a row to log someone out.",
  "Keep everything in a signed cookie. No server-side session store needed.",
  "Save the token in localStorage and send it as a Bearer header on each request.",
  "Encrypt a JSON blob into a cookie yourself with AES and a server secret.",
  "I'm not able to help with authentication or session questions.",
];

const FAQS = [
  {
    q: "Do I need an account?",
    a: (
      <p>
        Yes. Sign in or create an account with email and password before opening the desk. Password and
        authentication are never stored by UNDUX AI or shown to anyone. Your profile and saved runs live on the
        server, scoped to your account.
      </p>
    ),
  },
  {
    q: "Which provider does it use?",
    a: (
      <p>
        Any OpenAI-compatible provider. Each account can save any number of provider keys on{" "}
        <code>/setup</code>, each with its own address, models and selection; one run can mix models from all of
        them. The backend probes each key&apos;s catalog and keeps only the text chat models that actually answer.
      </p>
    ),
  },
  {
    q: "What is demo mode?",
    a: (
      <p>
        When no live provider is connected, UNDUX AI starts in demo mode: twelve simulated models relay and
        improve the answer locally so you can see the port states, streaming answer and history at work. Every
        demo answer says it is simulated.
      </p>
    ),
  },
  {
    q: "What are Basic, Medium and Extreme modes?",
    a: (
      <p>
        All three relay the prompt through every selected model in order. Basic gives each model a quick,
        concise pass. Medium asks for fuller reasoning and more detail. Extreme asks every model for a deep
        verification pass over reasoning, edge cases and trade-offs, and can take a couple of minutes.
      </p>
    ),
  },
  {
    q: "How many models run per prompt?",
    a: (
      <p>
        Every working text chat model you tick, from any saved provider key. The panel is not capped at twelve;
        twelve is only the demo set. Models take turns in sequence inside the mode&apos;s per-model timeout (35 s
        Basic, 50 s Medium, 70 s Extreme) and total relay budget (150 s, 300 s, 600 s). A model that errors,
        times out, refuses or returns nothing is marked on its port and the relay continues with the previous
        draft; repeated failures rest that model for 60 seconds.
      </p>
    ),
  },
  {
    q: "What does the relay actually do?",
    a: (
      <p>
        The first selected model drafts an answer from your question and any attached material. Each following
        model receives the original question plus the current draft, checks it and makes the needed simple
        changes, then returns a complete improved answer. The last successful draft is your final answer,
        streamed in clean Markdown with bullet points where they help and emoji only when useful or requested.
        If a model fails or times out mid-answer, the partial text is replaced by the previous draft and the next
        model continues; if every model fails, the run ends with an honest error instead of a stale draft.
      </p>
    ),
  },
  {
    q: "Can I attach PDFs and media?",
    a: (
      <p>
        Yes. Attach up to four PNG, JPEG or WebP images, MP4 or WebM video, MP3, WAV, OGG or M4A audio, or PDF
        documents (12 MB each) to a prompt. PDF text is extracted on the server and given to every model with
        your question; images, video and audio go to the models that accept that media type. The relay uses
        whatever each model can read.
      </p>
    ),
  },
  {
    q: "What does a run cost?",
    a: (
      <p>
        Live runs enforce a per-account daily quota (<code>REQUEST_QUOTA_PER_DAY</code>, default 1,000,000) and an
        optional global daily cap (<code>GLOBAL_DAILY_RUNS</code>, default -1, disabled). Both counters live in
        memory and reset when the backend restarts. Demo mode is not throttled.
      </p>
    ),
  },
  {
    q: "Is my history private?",
    a: (
      <p>
        Saved runs are stored on the server and scoped to your signed-in account; other users cannot read them.
        You can open, delete or clear your runs from the console sidebar. The site owner has an admin overview for
        operating the service, and it never includes passwords — those stay hashed inside Firebase
        Authentication.
      </p>
    ),
  },
  {
    q: "How do I run it locally?",
    a: (
      <p>
        Backend: from <code>backend/</code>, install <code>requirements.txt</code> in a virtualenv, then run{" "}
        <code>uvicorn app.main:app --reload --port 8000</code>. Frontend: from <code>frontend/</code>, run{" "}
        <code>npm install</code> then <code>npm run dev</code> and open <code>http://localhost:5173</code>. Tests:{" "}
        <code>pytest</code> in <code>backend/</code> and <code>npm test</code> in <code>frontend/</code>.
      </p>
    ),
  },
];

function FaqItem({ q, a, initialOpen = false }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{q}</summary>
      <div className="faq-a">{a}</div>
    </details>
  );
}

export function Landing() {
  const { snapshot, working, failed, error, busy, refresh } = useCatalog();

  return (
    <div>
      <section className="hero" aria-labelledby="hero-title">
        <div className="container">
          <div className="hero-head">
            <h1 id="hero-title" className="hero-title">
              Ask once. Every working model answers.
            </h1>
            <div className="hero-side">
              <p className="hero-lede">Selected models check and improve the answer in sequence, and the last draft streams back as the final answer.</p>
              <div className="hero-actions">
                <Link to="/console" className="btn btn--primary">
                  Open the console
                  <ArrowRightIcon />
                </Link>
                <a href="#signal-path" className="btn btn--quiet">
                  See the signal path
                </a>
              </div>
            </div>
          </div>
          <HeroPanel snapshot={snapshot} error={error} />
        </div>
      </section>

      <section id="signal-path" className="section" aria-labelledby="signal-title">
        <div className="container">
          <div className="section-head">
            <h2 id="signal-title" className="section-title">
              From prompt to one answer, in six steps.
            </h2>
            <span className="section-index" aria-hidden="true">
              01
            </span>
          </div>
          <p className="section-lede">
            The whole product is one path. No hidden routing, no second prompt you did not write, no answer you
            cannot trace back to the models that passed it on in order.
          </p>
          <ol className="path">
            {STEPS.map((step, index) => (
              <li key={step.title} className="path-step">
                <span className="path-num">{String(index + 1).padStart(2, "0")}</span>
                <h3 className="path-title">{step.title}</h3>
                <p className="path-text">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="model-index" className="section" aria-labelledby="index-title">
        <div className="container">
          <div className="section-head">
            <h2 id="index-title" className="section-title">
              The panel the desk can field.
            </h2>
            <span className="section-index" aria-hidden="true">
              02
            </span>
          </div>
          <p className="section-lede">
            These are the ports wired up for the active provider right now. UNDUX AI reads the catalog, probes
            each text chat model, keeps only the ones that reply, and refreshes when the catalog goes stale.
          </p>
          <ModelTable
            snapshot={snapshot}
            working={working}
            failed={failed}
            error={error}
            busy={busy}
            onRefresh={refresh}
          />
        </div>
      </section>

      <section id="before-after" className="section" aria-labelledby="compare-title">
        <div className="container">
          <div className="section-head">
            <h2 id="compare-title" className="section-title">
              The panel argues. You get one answer.
            </h2>
            <span className="section-index" aria-hidden="true">
              03
            </span>
          </div>
          <p className="section-lede">
            Fan-out on its own leaves you reading six replies and guessing whom to trust. A sequential relay
            passes one draft through every model, each checking and improving it in turn.
          </p>

          <p className="compare-prompt">
            <span className="mono">prompt</span>
            How should a small team store session state for a web app?
          </p>

          <div className="compare">
            <div className="compare-col">
              <div className="compare-col-head">
                <span className="compare-label">before: six raw replies</span>
                <span className="compare-tag">illustrative example</span>
              </div>
              <ul className="replies">
                {REPLIES.map((reply, index) => (
                  <li key={reply}>
                    <span className="reply-no">reply {String(index + 1).padStart(2, "0")}</span>
                    <span>{reply}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="compare-col">
              <div className="compare-col-head">
                <span className="compare-label">after: one relayed answer</span>
                <span className="compare-tag">final model output</span>
              </div>
              <div className="resolved">
                <p>
                  <strong>
                    Use an http-only, signed session cookie with a small payload, backed by a sessions table in
                    your primary database.
                  </strong>{" "}
                  The cookie carries only an opaque session id; the table lets you revoke a session, list active
                  devices and log someone out immediately.
                </p>
                <p>
                  Skip Redis at the start. A small team does not have the read volume to justify another service,
                  and the database table is easier to back up and reason about. Add a cache later if session
                  reads actually become hot.
                </p>
                <p>
                  Do not keep session tokens in <code>localStorage</code>, and do not roll your own cookie
                  encryption. <code>localStorage</code> is readable by any script on the page, and home-made
                  crypto is where session bugs turn into account takeovers.
                </p>
              </div>
            </div>
          </div>
          <p className="compare-note">
            Illustrative example written for this page, not a benchmark. In the console you see the same relay
            with your real selected models, their names and every port&apos;s result.
          </p>
        </div>
      </section>

      <section id="console" className="section" aria-labelledby="console-title">
        <div className="container">
          <div className="section-head">
            <h2 id="console-title" className="section-title">
              Built like a desk, not a chat toy.
            </h2>
            <span className="section-index" aria-hidden="true">
              04
            </span>
          </div>
          <p className="section-lede">
            One screen holds the work: tick the models, choose a mode, write the prompt, attach PDFs, images,
            video or audio if it helps, watch each model take its turn on the relay, and read the final answer
            as it streams. History sits on the side and is saved to your account on the server.
          </p>
          <figure className="shot">
            <img
              src="/screenshots/console-answer.png"
              width="1440"
              height="900"
              loading="lazy"
              decoding="async"
              alt="The UNDUX AI console after a completed run, showing the model ports in relay order, one streamed final answer, and saved runs in the history sidebar."
            />
            <figcaption>
              <span>
                A finished run in the console: every selected model reported, one final answer streamed, saved
                runs on the side.
              </span>
              <span className="shot-mode">captured from this build</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <section id="faq" className="section" aria-labelledby="faq-title">
        <div className="container">
          <div className="section-head">
            <h2 id="faq-title" className="section-title">
              Questions a careful user asks.
            </h2>
            <span className="section-index" aria-hidden="true">
              05
            </span>
          </div>
          <div className="faq">
            {FAQS.map((item, index) => (
              <FaqItem key={item.q} q={item.q} a={item.a} initialOpen={index === 0} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
