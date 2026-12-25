import { useCallback, useEffect, useRef, useState } from "react";

import { streamAsk } from "./api.js";
import { getAuthToken } from "./cloud.js";

export const EMPTY_RUN = {
  phase: "idle",
  runId: null,
  prompt: "",
  models: [],
  ports: {},
  answer: "",
  done: null,
  error: null,
  demo: null,
  provider: null,
  providerLabel: null,
  mode: "medium",
  attachments: [],
  stage: null,
};

export function portStatus(run, modelId) {
  const status = run.ports[modelId]?.status ?? "queued";
  if (run.phase === "stopped" && (status === "running" || status === "queued")) return "stopped";
  return status;
}

/**
 * One SSE run at a time. `start` resets the run and consumes /api/ask;
 * `stop` aborts the request, which also cancels the producer on the server.
 */
export function useRunStream() {
  const [run, setRun] = useState(EMPTY_RUN);
  const abortRef = useRef(null);
  const tokenRef = useRef(0);

  useEffect(() => {
    return () => {
      tokenRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const reset = useCallback(() => {
    tokenRef.current += 1;
    abortRef.current?.abort();
    setRun(EMPTY_RUN);
  }, []);

  const start = useCallback(
    async ({ prompt, modelIds = null, models = [], mode = "medium", attachments = [] }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const token = ++tokenRef.current;

      const set = (updater) => {
        if (tokenRef.current === token) setRun(updater);
      };

      const queued = {};
      for (const m of models) queued[m.id] = { status: "queued" };
      set({
        ...EMPTY_RUN,
        phase: "running",
        prompt,
        models,
        ports: queued,
        mode,
        attachments,
      });

      let terminal = false;
      let pendingAnswer = "";
      let rafId = null;

      const flushAnswer = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (!pendingAnswer) return;
        const chunk = pendingAnswer;
        pendingAnswer = "";
        set((prev) => ({ ...prev, answer: prev.answer + chunk }));
      };

      const scheduleAnswer = (text) => {
        pendingAnswer += text;
        if (rafId !== null) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (!pendingAnswer || tokenRef.current !== token) return;
          const chunk = pendingAnswer;
          pendingAnswer = "";
          set((prev) => ({ ...prev, answer: prev.answer + chunk }));
        });
      };

      try {
        const authToken = await getAuthToken();
        if (!authToken) {
          set((prev) => ({ ...prev, phase: "error", error: "Your session expired. Sign in again." }));
          return;
        }
        await streamAsk({
          prompt,
          modelIds,
          mode,
          attachments,
          token: authToken,
          signal: controller.signal,
          onEvent(event, data) {
            if (tokenRef.current !== token) return;

            if (event === "run") {
              const ports = {};
              for (const m of data.models ?? []) ports[m.id] = { status: "queued" };
              set((prev) => ({
                ...prev,
                runId: data.run_id,
                demo: Boolean(data.demo),
                provider: data.provider,
                providerLabel: data.provider_label,
                mode: data.mode || prev.mode,
                attachments: Array.isArray(data.attachments) ? data.attachments : prev.attachments,
                models: data.models ?? [],
                ports,
              }));
            } else if (event === "stage") {
              set((prev) => ({
                ...prev,
                stage: {
                  stage: data.stage,
                  label: data.label,
                  step: data.step,
                  total: data.total,
                  model_id: data.model_id,
                  model_name: data.model_name,
                  phase: data.phase,
                },
              }));
            } else if (event === "port") {
              set((prev) => {
                const known = prev.models.some((m) => m.id === data.id);
                return {
                  ...prev,
                  models: known
                    ? prev.models
                    : [...prev.models, { id: data.id, name: data.name || data.id }],
                  ports: {
                    ...prev.ports,
                    [data.id]: { status: data.status, latency_ms: data.latency_ms, error: data.error },
                  },
                };
              });
            } else if (event === "restart") {
              pendingAnswer = "";
              if (rafId !== null) {
                cancelAnimationFrame(rafId);
                rafId = null;
              }
              set((prev) => ({
                ...prev,
                answer: typeof data.text === "string" ? data.text : "",
              }));
            } else if (event === "delta") {
              if (data.text) scheduleAnswer(data.text);
            } else if (event === "done") {
              terminal = true;
              flushAnswer();
              set((prev) => ({
                ...prev,
                phase: "done",
                stage: null,
                done: data,
                mode: data.mode || prev.mode,
              }));
            } else if (event === "fail") {
              terminal = true;
              flushAnswer();
              set((prev) => ({
                ...prev,
                phase: "error",
                stage: null,
                error: data.message || "The run stopped unexpectedly. Try again.",
              }));
            }
          },
        });

        flushAnswer();
        if (tokenRef.current !== token || terminal) return;
        if (controller.signal.aborted) {
          set((prev) => ({ ...prev, phase: "stopped", stage: null, error: "Stopped before the run finished." }));
        } else {
          set((prev) => ({
            ...prev,
            phase: "error",
            stage: null,
            error: prev.answer
              ? "The answer stopped before it finished. Try again for a complete one."
              : "The run ended without an answer. Try again.",
          }));
        }
      } catch (err) {
        flushAnswer();
        if (tokenRef.current !== token) return;
        if (err?.name === "AbortError" || controller.signal.aborted) {
          set((prev) => ({ ...prev, phase: "stopped", stage: null, error: "Stopped before the run finished." }));
        } else {
          set((prev) => ({
            ...prev,
            phase: "error",
            stage: null,
            error: err?.message || "The run could not start. Check the backend and try again.",
          }));
        }
      }
    },
    [],
  );

  return { run, start, stop, reset };
}
