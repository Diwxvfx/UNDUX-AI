import { useEffect, useMemo, useRef } from "react";

import { editorLabel, formatMs, pad2 } from "../lib/format.js";
import { renderMarkdown } from "../lib/markdown.js";
import { Link } from "../lib/router.jsx";
import { portStatus, useRunStream } from "../lib/useRunStream.js";
import { ArrowRightIcon, RefreshIcon } from "./Icons.jsx";

export const SAMPLE_PROMPT = "Design a rate limiter for a public API.";
const GHOST_PORTS = 12;

function heroState(status, port) {
  if (status === "done" && port?.latency_ms != null) return formatMs(port.latency_ms);
  return status;
}

export function HeroPanel({ snapshot, error }) {
  const { run, start } = useRunStream();
  const autoRef = useRef(false);
  const answerRef = useRef(null);

  const working = useMemo(() => (snapshot?.models ?? []).filter((m) => m.status === "working"), [snapshot]);
  const demo = Boolean(snapshot?.demo);
  const liveIdle = Boolean(snapshot) && !demo && run.phase === "idle";
  const phase = run.phase;
  const running = phase === "running";

  const begin = () => {
    if (!working.length) return;
    start({
      prompt: SAMPLE_PROMPT,
      modelIds: null,
      models: working.map((m) => ({ id: m.id, name: m.name || m.id })),
    });
  };

  // Demo mode plays the sample once so the panel is alive without spending a live call.
  useEffect(() => {
    if (autoRef.current || !demo || working.length === 0) return;
    autoRef.current = true;
    start({
      prompt: SAMPLE_PROMPT,
      modelIds: null,
      models: working.map((m) => ({ id: m.id, name: m.name || m.id })),
    });
  }, [demo, working, start]);

  // Follow the stream while it writes, then return to the top for the finished answer.
  useEffect(() => {
    const el = answerRef.current;
    if (!el) return;
    if (phase === "running") el.scrollTop = el.scrollHeight;
    else if (phase === "done" || phase === "error" || phase === "stopped") el.scrollTop = 0;
  }, [run.answer, phase]);

  const list = phase === "idle" ? working : run.models;

  let modeLabel = "connecting";
  if (snapshot) modeLabel = demo ? "demo mode, simulated" : "live";
  else if (error) modeLabel = "backend offline";

  let answerMeta = "final: standby";
  if (!snapshot && error) {
    answerMeta = "final: offline";
  } else if (phase === "done" && run.done?.final_model) {
    answerMeta = `final: ${editorLabel(run.models, run.done.final_model)}`;
  } else if (running && run.stage?.model_id) {
    const name = run.stage.model_name || editorLabel(run.models, run.stage.model_id);
    answerMeta =
      run.stage.step && run.stage.total
        ? `step ${run.stage.step} of ${run.stage.total}: ${name}`
        : name;
  } else if (running) {
    answerMeta = "relay starting";
  }

  let waitText = "Press run sample to pass the prompt through every working model in order.";
  if (!snapshot) {
    waitText = error
      ? "The backend is not answering. Start it from backend/ on port 8000, then reload this page."
      : "Reading the model panel. The sample run starts as soon as the working ports are ready.";
  } else if (working.length === 0) {
    waitText = snapshot.note || "No working ports yet. Re-test from the model index below.";
  } else if (liveIdle) {
    waitText =
      "Live mode is on, so nothing is sent until you press run sample. The prompt then relays through every working model in order.";
  } else if (running) {
    if (run.stage?.step && run.stage?.total) {
      const who =
        run.stage.model_name || editorLabel(run.models, run.stage.model_id) || "The next model";
      waitText =
        run.stage.phase === "draft"
          ? `Step ${run.stage.step} of ${run.stage.total}: ${who} is drafting the first answer.`
          : `Step ${run.stage.step} of ${run.stage.total}: ${who} is checking and improving the previous draft.`;
    } else {
      waitText =
        "The first selected model is drafting the answer. Each next model checks and improves the draft in order.";
    }
  } else if (phase === "stopped") {
    waitText = "Stopped before the relay finished an answer.";
  } else if (phase === "error") {
    waitText = "No answer was produced for this sample run.";
  }

  const answerTitle = phase === "done" ? "final answer" : running ? "relay draft" : "one answer";
  const runCta = liveIdle ? "Run sample" : "Run again";
  const answerHtml =
    renderMarkdown(run.answer) + (running ? '<span class="caret" aria-hidden="true"></span>' : "");

  return (
    <div className="patch" role="region" aria-label="Live patch panel sample run">
      <div className="patch-bar">
        <div className="patch-bar-left">
          <span className="patch-label">patch panel</span>
          <span className="patch-count">
            {snapshot ? `${working.length} working ports` : "reading panel"}
          </span>
          <span className="patch-prompt" title={SAMPLE_PROMPT}>
            sample prompt: {SAMPLE_PROMPT}
          </span>
        </div>
        <div className="patch-bar-right">
          <span className="patch-mode">{modeLabel}</span>
          <button
            type="button"
            className="text-btn text-btn--plain"
            onClick={begin}
            disabled={running || working.length === 0}
            aria-busy={running ? "true" : "false"}
          >
            <RefreshIcon />
            {runCta}
          </button>
          <Link
            to={`/console?prompt=${encodeURIComponent(SAMPLE_PROMPT)}`}
            className="text-btn text-btn--plain"
          >
            Open in console
            <ArrowRightIcon />
          </Link>
        </div>
      </div>

      <div className="patch-body">
        <div className="patch-ports" role="group" tabIndex={0} aria-label="Model ports in this sample run">
          {!snapshot &&
            Array.from({ length: GHOST_PORTS }, (_, i) => (
              <div key={i} className="port port--ghost" aria-hidden="true" />
            ))}

          {snapshot && working.length === 0 && (
            <p className="patch-ports-empty">
              {error ? "The backend is offline. No ports to show." : snapshot.note || "No working ports yet."}
            </p>
          )}

          {snapshot &&
            working.length > 0 &&
            list.map((model, index) => {
              const port = run.ports[model.id];
              const status = phase === "idle" ? "ready" : portStatus(run, model.id);
              return (
                <div
                  key={model.id}
                  className="port"
                  data-state={status}
                  title={`${model.name || model.id}, ${model.id}`}
                >
                  <div className="port-top">
                    <span className="port-num">{pad2(index + 1)}</span>
                    <span className="port-state">
                      {heroState(status, port)}
                      {status === "done" ? <span className="visually-hidden"> passed</span> : null}
                    </span>
                  </div>
                  <span className="port-name">{model.name || model.id}</span>
                  <span className="port-id">{model.id}</span>
                </div>
              );
            })}
        </div>

        <div className="patch-answer">
          <div className="patch-answer-head">
            <span className="patch-answer-title">{answerTitle}</span>
            <span className="patch-answer-editor mono" title={answerMeta}>
              {answerMeta}
            </span>
          </div>
          {run.answer ? (
            <div
              ref={answerRef}
              className="patch-answer-text markdown"
              role="group"
              tabIndex={0}
              aria-label="Sample answer, scrollable"
              dangerouslySetInnerHTML={{ __html: answerHtml }}
            />
          ) : (
            <p className="patch-answer-text patch-answer-wait">{waitText}</p>
          )}
        </div>
      </div>
    </div>
  );
}
