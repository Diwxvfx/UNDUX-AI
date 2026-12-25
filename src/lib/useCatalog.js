import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { discoverModels, fetchModels } from "./api.js";
import { getAuthToken } from "./cloud.js";

/**
 * Loads the model panel from the backend and keeps polling while discovery is running.
 * `refresh` forces a fresh discovery pass; it resolves when the backend finishes testing.
 */
export function useCatalog() {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const alive = useRef(true);
  const refreshRef = useRef(false);

  const load = useCallback(async () => {
    try {
      // The token lets the backend resolve this signed-in user's saved provider setup.
      const token = await getAuthToken();
      const snap = await fetchModels(token);
      if (!alive.current) return null;
      setSnapshot(snap);
      setError(null);
      return snap;
    } catch (err) {
      if (!alive.current) return null;
      setError(err?.message || "Could not reach the backend.");
      return null;
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const discovering = Boolean(snapshot?.discovering || refreshing);

  useEffect(() => {
    if (!discovering) return undefined;
    const timer = setInterval(async () => {
      try {
        const token = await getAuthToken();
        const snap = await fetchModels(token);
        if (!alive.current) return;
        setSnapshot(snap);
        setError(null);
      } catch {
        /* transient poll failure: keep the last snapshot and try again */
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [discovering]);

  const refresh = useCallback(async () => {
    if (refreshRef.current) return;
    refreshRef.current = true;
    setRefreshing(true);
    try {
      const token = await getAuthToken();
      await discoverModels(true, token);
      await load();
    } catch (err) {
      if (alive.current) setError(err?.message || "Could not reach the backend.");
    } finally {
      refreshRef.current = false;
      if (alive.current) setRefreshing(false);
    }
  }, [load]);

  const working = useMemo(() => (snapshot?.models ?? []).filter((m) => m.status === "working"), [snapshot]);
  const failed = useMemo(() => (snapshot?.models ?? []).filter((m) => m.status !== "working"), [snapshot]);
  const busy = Boolean(snapshot?.discovering || refreshing);

  return { snapshot, working, failed, error, refreshing, busy, refresh, reload: load };
}
