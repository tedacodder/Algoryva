import { RUN_TIMEOUT_MS } from "./limits";
import { runOutcomeSchema, type RunOutcome, type RunRequest } from "./run-contract";

export const RUN_ENDPOINT = "/api/ide/run";

export type RunResult = { ok: true; outcome: RunOutcome } | { ok: false; code: string; message: string };

function readError(body: unknown, status: number): { code: string; message: string } {
  const error = body && typeof body === "object" && "error" in body ? (body as { error: unknown }).error : undefined;
  if (error && typeof error === "object" && "code" in error && "message" in error) {
    const { code, message } = error as { code: unknown; message: unknown };
    if (typeof code === "string" && typeof message === "string") return { code, message };
  }
  return { code: `http_${status}`, message: `The server returned an error (${status}).` };
}

/** Sends one run request. Every failure becomes a readable result, never an exception. */
export async function requestRun(request: RunRequest, external?: AbortSignal, fetcher: typeof fetch = fetch): Promise<RunResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RUN_TIMEOUT_MS);
  const cancel = () => controller.abort();
  external?.addEventListener("abort", cancel);
  try {
    const response = await fetcher(RUN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, ...readError(body, response.status) };
    const parsed = runOutcomeSchema.safeParse(body);
    if (!parsed.success) return { ok: false, code: "bad_response", message: "The server sent a response the editor could not read." };
    return { ok: true, outcome: parsed.data };
  } catch {
    if (external?.aborted) return { ok: false, code: "cancelled", message: "The run was cancelled." };
    if (controller.signal.aborted) return { ok: false, code: "timeout", message: "The server took too long to answer. Try again." };
    return { ok: false, code: "network", message: "Could not reach the server. Check your connection and try again." };
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", cancel);
  }
}
