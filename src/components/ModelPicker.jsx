import { RefreshIcon, SearchIcon } from "./Icons.jsx";

function modelTitle(model) {
  const latency = model.latency_ms != null ? `, tested in ${model.latency_ms} ms` : "";
  const source = model.source_model_id || model.id;
  const provider = model.provider_label ? `${model.provider_label} · ` : "";
  return `${provider}${model.name || source}, ${source}${latency}`;
}

export function ModelPicker({
  snapshot,
  working,
  failed,
  visible,
  filter,
  selected,
  selectedCount,
  isRunning,
  error,
  busy,
  onFilter,
  onToggle,
  onSelectAll,
  onClear,
  onRefresh,
  onReload,
}) {
  const allSelected = working.length > 0 && selectedCount === working.length;

  let body;
  if (!snapshot) {
    body = error ? (
      <div className="picker-state" role="alert">
        <strong>The backend is not answering.</strong>
        <span>{error}</span>
        <span>
          Start it from <code>backend/</code> with <code>uvicorn app.main:app --reload --port 8000</code>, then
          try again.
        </span>
        <div>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onReload}>
            Try again
          </button>
        </div>
      </div>
    ) : (
      <div className="picker-state">
        <strong>Reading the model panel.</strong>
        <span>Fetching the provider catalog and its tested ports.</span>
        <div className="progress-line" aria-hidden="true" />
      </div>
    );
  } else if (working.length === 0) {
    body = (
      <div className="picker-state">
        <strong>{busy ? "Testing the models the provider exposes." : "No working ports yet."}</strong>
        <span>
          {snapshot.note
            ? "Resolve the note above, then press re-test models."
            : "Each text chat model gets a one-line probe. Ports that reply appear here as working."}
        </span>
        {busy ? <div className="progress-line" aria-hidden="true" /> : null}
        <div>
          <button type="button" className="btn btn--quiet btn--sm" onClick={onRefresh} disabled={busy}>
            <RefreshIcon />
            {busy ? "Testing models…" : "Re-test models"}
          </button>
        </div>
      </div>
    );
  } else if (visible.length === 0) {
    body = (
      <div className="picker-state">
        <strong>No port matches &ldquo;{filter}&rdquo;.</strong>
        <div>
          <button type="button" className="btn btn--quiet btn--sm" onClick={() => onFilter("")}>
            Clear filter
          </button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="picker-grid">
        {visible.map((model) => {
          const checked = selected === null || selected.has(model.id);
          return (
            <label
              key={model.id}
              className="pick-port"
              data-checked={checked ? "true" : "false"}
              title={modelTitle(model)}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={isRunning}
                onChange={() => onToggle(model.id)}
              />
              <span className="pick-name">{model.name || model.source_model_id || model.id}</span>
              <span className="pick-id">
                {model.provider_label
                  ? `${model.provider_label} · ${model.source_model_id || model.id}`
                  : model.id}
              </span>
            </label>
          );
        })}
      </div>
    );
  }

  return (
    <div className="panel-picker">
      <div className="panel-picker-head">
        <span className="panel-picker-title">
          panel
          <span className="panel-picker-count">
            {snapshot ? `${selectedCount} of ${working.length} ticked` : "loading"}
          </span>
        </span>
        <div className="picker-tools">
          <button
            type="button"
            className="text-btn text-btn--plain"
            onClick={onSelectAll}
            disabled={isRunning || allSelected || working.length === 0}
          >
            Select all
          </button>
          <button
            type="button"
            className="text-btn text-btn--plain"
            onClick={onClear}
            disabled={isRunning || selectedCount === 0}
          >
            Select none
          </button>
        </div>
      </div>

      {working.length > 0 && (
        <div className="picker-search">
          <SearchIcon />
          <label className="visually-hidden" htmlFor="port-filter">
            Filter ports by name or id
          </label>
          <input
            id="port-filter"
            className="filter-input"
            type="search"
            value={filter}
            onChange={(event) => onFilter(event.target.value)}
            placeholder="Filter ports by name or id"
            autoComplete="off"
            spellCheck="false"
          />
        </div>
      )}

      {snapshot?.note && (
        <p className="picker-note" role="status">
          {snapshot.note}
        </p>
      )}

      {body}
    </div>
  );
}
