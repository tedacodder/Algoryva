"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { requestRun } from "@/lib/ide/client";
import type { RunOutcome, RunRequest } from "@/lib/ide/run-contract";

export type RunView =
  | { phase: "idle" }
  | { phase: "running"; startedAt: number }
  | { phase: "finished"; outcome: RunOutcome; at: number }
  | { phase: "failed"; code: string; message: string; at: number };

/** One run at a time. A second start while a run is in flight is ignored, which blocks accidental double clicks. */
export function useRun() {
  const [view, setView] = useState<RunView>({ phase: "idle" });
  const active = useRef<AbortController | null>(null);

  const start = useCallback(async (request: RunRequest) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setView({ phase: "running", startedAt: Date.now() });
    const result = await requestRun(request, controller.signal);
    active.current = null;
    const at = Date.now();
    setView(
      result.ok
        ? { phase: "finished", outcome: result.outcome, at }
        : { phase: "failed", code: result.code, message: result.message, at },
    );
  }, []);

  const cancel = useCallback(() => active.current?.abort(), []);

  const reset = useCallback(() => {
    if (!active.current) setView({ phase: "idle" });
  }, []);

  useEffect(() => () => active.current?.abort(), []);

  return { view, start, cancel, reset, running: view.phase === "running" };
}
