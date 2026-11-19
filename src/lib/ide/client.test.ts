import { afterEach, describe, expect, it, vi } from "vitest";
import { requestRun, RUN_ENDPOINT } from "./client";

const request = { language: "python" as const, code: "print(1)", stdin: "" };
const outcome = { status: "finished", exitCode: 0, stdout: "1\n", stderr: "", compileOutput: "", timeMs: 4, memoryKb: null };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => vi.restoreAllMocks());

describe("requestRun", () => {
  it("posts the request to the run endpoint and returns the outcome", async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(outcome));
    const result = await requestRun(request, undefined, fetcher as unknown as typeof fetch);
    expect(result).toEqual({ ok: true, outcome });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(RUN_ENDPOINT);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual(request);
  });

  it("passes through the server's error code and message", async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ error: { code: "execution_not_configured", message: "Not enabled." } }, 503));
    expect(await requestRun(request, undefined, fetcher as unknown as typeof fetch)).toEqual({ ok: false, code: "execution_not_configured", message: "Not enabled." });
  });

  it("maps an error without a readable body to its HTTP status", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response("<html>", { status: 502 }));
    const result = await requestRun(request, undefined, fetcher as unknown as typeof fetch);
    expect(result).toMatchObject({ ok: false, code: "http_502" });
  });

  it("refuses a success response that does not match the outcome contract", async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse({ status: "accepted" }));
    expect(await requestRun(request, undefined, fetcher as unknown as typeof fetch)).toMatchObject({ ok: false, code: "bad_response" });
  });

  it("reports a network failure as a readable result", async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await requestRun(request, undefined, fetcher as unknown as typeof fetch)).toMatchObject({ ok: false, code: "network" });
  });

  it("reports a cancellation made by the user as cancelled, not as a network error", async () => {
    const controller = new AbortController();
    const fetcher = vi.fn().mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      controller.abort();
    }));
    expect(await requestRun(request, controller.signal, fetcher as unknown as typeof fetch)).toMatchObject({ ok: false, code: "cancelled" });
  });
});
