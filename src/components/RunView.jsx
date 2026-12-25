import { useEffect, useMemo, useRef, useState } from "react";

import { editorLabel, formatMs, pad2 } from "../lib/format.js";
import { renderMarkdown } from "../lib/markdown.js";
import { modeLabel } from "../lib/modes.js";
import { portStatus } from "../lib/useRunStream.js";
import { CheckIcon, CopyIcon, GearIcon, StopIcon } from "./Icons.jsx";

export function RunView({
  run,
  isHistory = false,
  sectionRef,
  backLabel = "Back to current run",
  onBack,
  onRetry,
  onStop,
}) {
  const running = run.phase === "running";
  const total = run.models.length || run.done?.total || 0;
  const answered = run.models.reduce(
    (count, model) => count + (portStatus(run, model.id) === "done" ? 1 : 0),
    0,
  );
  const passed = run.done?.passed ?? answered;
  const unfinished = run.models.filter((model) => portStatus(run, model.id) !== "done");
  const attachments = Array.isArray(run.attachments) ? run.attachments : [];

  const [copied, setCopied] = useState(false);
  const [copyNote, setCopyNote] = useState("");
  const [showRunGear, setShowRunGear] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  useEffect(() => {
    setCopied(false);
    setCopyNote("");
  }, [run.runId]);

  async function handleCopy() {
    clearTimeout(timerRef.current);
    try {
      await navigator.clipboard.writeText(run.answer);
      setCopied(true);
      setCopyNote("Copied to clipboard.");
      timerRef.current = setTimeout(() => {
        setCopied(false);
        setCopyNote("");
      }, 1800);
    } catch {
      setCopied(false);
      setCopyNote("Copy was blocked by the browser. Select the answer text instead.");
    }
  }

  let statusText;
  if (running) {
    if (run.stage?.step && run.stage?.total) {
      statusText = `step ${run.stage.step} of ${run.stage.total} · ${answered} of ${total} passed`;
    } else {
      statusText = `${answered} of ${total} passed`;
    }
  } else if (run.phase === "done") statusText = `complete in ${formatMs(run.done?.latency_ms)}`;
  else if (run.phase === "stopped") statusText = `stopped, ${answered} of ${total} passed`;
  else statusText = "run failed";

  let answerMeta = "";
  const finalModel = run.done?.final_model || run.done?.editor_model || null;
  if (finalModel) {
    answerMeta = `final: ${editorLabel(run.models, finalModel)}`;
  } else if (running && run.stage?.model_id) {
    const stepName = run.stage.model_name || editorLabel(run.models, run.stage.model_id);
    if (run.stage.step && run.stage.total) {
      answerMeta = `step ${run.stage.step} of ${run.stage.total}: ${stepName}`;
    } else {
      answerMeta = stepName;
    }
  }

  let answerTitle = "final answer";
  if (running) answerTitle = run.answer ? "current draft" : "relay answer";
  else if (run.phase === "stopped") answerTitle = "partial answer";
  else if (run.phase === "error") answerTitle = "answer not finished";

  let waitText = "No answer text was returned.";
  if (running) {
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
  } else if (run.phase === "stopped") {
    waitText = "Stopped before the relay finished. Partial output is not saved to history.";
  } else if (run.phase === "error") {
    waitText = "No answer was produced for this run.";
  }

  let failedNote = "";
  if (run.phase === "done" && unfinished.length > 0) {
    const listed = unfinished
      .slice(0, 3)
      .map((model) => `${model.name || model.id} (${portStatus(run, model.id)})`)
      .join(", ");
    const more = unfinished.length > 3 ? `, and ${unfinished.length - 3} more` : "";
    failedNote = `${unfinished.length} ${unfinished.length === 1 ? "model" : "models"} did not pass: ${listed}${more}. The relay still produced an answer from ${passed} ${passed === 1 ? "model" : "models"}.`;
  }

  const answerHtml = useMemo(
    () => (run.answer ? renderMarkdown(run.answer) : ""),
    [run.answer],
  );
  const displayHtml = answerHtml
    ? answerHtml + (running ? '<span class="caret answer-caret" aria-hidden="true"></span>' : "")
    : "";

  return (
    <section className="run" ref={sectionRef} aria-label={isHistory ? "Saved run" : "Current run"}>
      <div className="run-head">
        <div className="run-head-title">
          {!running && unfinished.length > 0 ? (
            <button
              type="button"
              className="gear-btn"
              onClick={() => setShowRunGear((prev) => !prev)}
              aria-expanded={showRunGear}
              aria-label="Run details"
              title="Run details"
            >
              <GearIcon />
            </button>
          ) : null}
          <span className="run-title">{isHistory ? "saved run" : "run"}</span>
          <span className="run-mode">{modeLabel(run.mode)} mode</span>
          <span className="run-id mono">{run.runId || "not started"}</span>
        </div>
        <div className="run-head-actions">
          <span className="run-status" data-state={run.phase} role="status">
            {statusText}
          </span>
          {running && onStop ? (
            <button type="button" className="btn btn--quiet btn--sm run-stop" onClick={onStop}>
              <StopIcon />
              Stop run
            </button>
          ) : null}
        </div>
      </div>

      <p className="run-prompt">
        <span className="run-prompt-label mono">prompt</span>
        <span className="run-prompt-text" title={run.prompt}>
          {run.prompt}
        </span>
      </p>

      {attachments.length > 0 && (
        <ul className="run-attachments" aria-label="Attached media">
          {attachments.map((item) => (
            <li key={item.id} className="run-attachment">
              {item.name || "file"}
            </li>
          ))}
        </ul>
      )}

      {running && (
        <div className="run-stage" aria-live="polite">
          <span>{run.stage?.label || "Relaying the prompt through the selected models in order."}</span>
          <div className="progress-line" aria-hidden="true" />
        </div>
      )}

      {isHistory && (
        <p className="run-note">
          Viewing a saved run from your account.{" "}
          <button type="button" className="text-btn text-btn--plain" onClick={onBack}>
            {backLabel}
          </button>
        </p>
      )}

      <div className="lanes" role="group" tabIndex={0} aria-label="Model ports in relay order">
        {run.models.map((model, index) => {
          const port = run.ports[model.id];
          const status = portStatus(run, model.id);
          const showError = status === "error" || status === "timeout" || status === "skipped";
          return (
            <div
              key={model.id}
              className="lane"
              data-status={status}
              title={`${model.name || model.id}, ${model.id}`}
            >
              <div className="lane-top">
                <span className="lane-num">{pad2(index + 1)}</span>
                <span className="lane-state">
                  {status === "done" && port?.latency_ms != null ? (
                    <>
                      <span className="visually-hidden">passed in </span>
                      {formatMs(port.latency_ms)}
                    </>
                  ) : (
                    status
                  )}
                </span>
              </div>
              <span className="lane-name">{model.name || model.id}</span>
              <span className="lane-meta">{showError && port?.error ? port.error : model.id}</span>
            </div>
          );
        })}
      </div>

      {showRunGear && failedNote && <p className="run-note">{failedNote}</p>}
      {run.phase === "stopped" && (
        <p className="run-note">Run stopped. The partial answer below is kept on screen but not saved to history.</p>
      )}

      <div className="answer">
        <div className="answer-head">
          <span className="answer-title">{answerTitle}</span>
          {answerMeta ? (
            <span className="answer-editor mono" title={answerMeta}>
              {answerMeta}
            </span>
          ) : null}
        </div>
        {run.answer ? (
          <div className="markdown" dangerouslySetInnerHTML={{ __html: displayHtml }} />
        ) : (
          <p className="answer-wait">{waitText}</p>
        )}
      </div>

      {run.phase === "error" && (
        <div className="run-error" role="alert">
          <span>{run.error || "The run stopped unexpectedly. Try again."}</span>
          {onRetry ? (
            <button type="button" className="text-btn text-btn--plain" onClick={onRetry}>
              Try again
            </button>
          ) : null}
        </div>
      )}

      {!running && (
        <div className="run-foot">
          <div className="run-foot-meta">
            {run.done ? <span>{formatMs(run.done.latency_ms)} total</span> : null}
            <span>
              {passed} of {total} models passed
            </span>
          </div>
          {run.answer ? (
            <div className="run-foot-actions">
              <span className="run-copy-status" role="status">
                {copyNote}
              </span>
              <button type="button" className="text-btn text-btn--plain" onClick={handleCopy}>
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? "Copied" : "Copy answer"}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
