import "server-only";
import type { RunOutcome, RunRequest } from "./run-contract";

/**
 * A runner executes one submission inside an isolated sandbox and reports what happened. Implementations live outside
 * the Next.js process (see docs/CLOUD_STUDIO.md). This file never runs code itself.
 */
export interface Runner {
  run(request: RunRequest, signal: AbortSignal): Promise<RunOutcome>;
}

type RunnerFactory = () => Runner;

/** Named adapters are registered here once they exist. Until then every name resolves to no runner. */
const RUNNERS: Record<string, RunnerFactory> = {};

/**
 * Returns the runner named by IDE_RUNNER, or null when execution is disabled. Unset, unknown, or unimplemented names
 * return null, so the route answers 503 instead of running anything unsandboxed.
 */
export function getRunner(name: string | undefined = process.env.IDE_RUNNER): Runner | null {
  const key = name?.trim() ?? "";
  if (!key || !Object.prototype.hasOwnProperty.call(RUNNERS, key)) return null;
  return RUNNERS[key]();
}
