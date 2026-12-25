import { formatMs, formatTested, pad2 } from "../lib/format.js";
import { RefreshIcon } from "./Icons.jsx";

export function ModelTable({ snapshot, working, failed, error, busy, onRefresh }) {
  const tested = formatTested(snapshot?.last_tested);
  const total = snapshot?.summary?.total ?? 0;

  let countText = "Reading the panel…";
  if (snapshot) {
    const base = `${working.length} working of ${total} tested`;
    countText = snapshot.demo ? `${base}, simulated locally` : base;
  } else if (error) {
    countText = "Panel offline";
  }

  return (
    <div>
      <div className="index-tools">
        <p className="index-count" role="status">
          {countText}
        </p>
        <button
          type="button"
          className="btn btn--quiet btn--sm"
          onClick={onRefresh}
          disabled={busy || (!snapshot && !error)}
          aria-busy={busy ? "true" : "false"}
        >
          <RefreshIcon />
          {busy ? "Testing models…" : "Re-test models"}
        </button>
      </div>

      {error && !snapshot && (
        <div className="notice" role="alert">
          <strong>The backend is not answering.</strong>
          <span>
            {error} Start it from <code>backend/</code> with{" "}
            <code>uvicorn app.main:app --reload --port 8000</code>, then press re-test models.
          </span>
        </div>
      )}

      {error && snapshot && (
        <div className="notice notice--quiet" role="status">
          <span>The last refresh did not finish: {error}</span>
        </div>
      )}

      {snapshot?.demo && (
        <div className="notice notice--quiet">
          <span>
            Demo mode is on. These ports are simulated locally and cost nothing. Press re-test models once a live
            provider is connected.
          </span>
        </div>
      )}

      {snapshot && !snapshot.demo && tested && (
        <div className="notice notice--quiet">
          <span>Last tested at {tested}. Live runs relay the prompt through every ticked working port in order.</span>
        </div>
      )}

      {snapshot?.note && (
        <div className="notice" role="status">
          <span>{snapshot.note}</span>
        </div>
      )}

      {snapshot && working.length === 0 && (
        <div className="notice" role="status">
          <span>
            {snapshot.note
              ? "Re-test once the note above is resolved."
              : snapshot.discovering
                ? "Testing the models the provider exposes. Working ports appear here as they answer."
                : "No working models yet. Press re-test models to run the probes again."}
          </span>
          {busy ? <div className="progress-line" aria-hidden="true" /> : null}
        </div>
      )}

      {working.length > 0 && (
        <div className="index-scroll" tabIndex={0} role="region" aria-label="Working models table, scrollable">
          <table className="index-table">
            <caption className="visually-hidden">
              Working models discovered and tested from the active provider
            </caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">model</th>
                <th scope="col">probe</th>
                <th scope="col">latency</th>
              </tr>
            </thead>
            <tbody>
              {working.map((model, index) => (
                <tr key={model.id}>
                  <td className="index-num">{pad2(index + 1)}</td>
                  <td>
                    <span className="index-name">{model.name || model.id}</span>
                    <span className="index-model">{model.id}</span>
                  </td>
                  <td>
                    <span className="index-probe" data-status="working">
                      working
                    </span>
                  </td>
                  <td className="index-num">
                    {model.latency_ms != null
                      ? formatMs(model.latency_ms)
                      : snapshot?.demo
                        ? "simulated"
                        : "n/a"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {failed.length > 0 && (
        <details className="failed">
          <summary>
            {failed.length} tested {failed.length === 1 ? "model" : "models"} did not answer. Show them
          </summary>
          <ul>
            {failed.map((model) => (
              <li key={model.id}>
                <span className="index-model">{model.id}</span>
                <span className="fail-reason">{model.error || "probe failed"}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
