import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  limitOrThrow: vi.fn(),
  getRunner: vi.fn(),
  run: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: m.getCurrentUser }));
vi.mock("@/lib/api/limits", () => ({ limitOrThrow: m.limitOrThrow, checkOrThrow: vi.fn() }));
vi.mock("@/lib/ide/runner", () => ({ getRunner: m.getRunner }));

import { POST } from "./route";

const post = (body: unknown, headers: Record<string, string> = { "Content-Type": "application/json" }) =>
  POST(new Request("https://algoryva.test/api/ide/run", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));

const valid = { language: "python", code: "print(1)", stdin: "" };

beforeEach(() => {
  vi.clearAllMocks();
  m.getCurrentUser.mockResolvedValue({ id: "u1" });
  m.limitOrThrow.mockResolvedValue(undefined);
  m.getRunner.mockReturnValue(null);
});

describe("POST /api/ide/run", () => {
  it("requires a signed-in user before reading the body", async () => {
    m.getCurrentUser.mockResolvedValue(null);
    const response = await post(valid);
    expect(response.status).toBe(401);
    expect((await response.json()).error.code).toBe("unauthorized");
    expect(m.getRunner).not.toHaveBeenCalled();
  });

  it("rate limits per user before doing any work", async () => {
    const { ApiError } = await import("@/lib/api/errors");
    m.limitOrThrow.mockRejectedValue(new ApiError(429, "rate_limited", "Too many.", { "Retry-After": "3600" }));
    const response = await post(valid);
    expect(response.status).toBe(429);
    expect(m.limitOrThrow).toHaveBeenCalledWith("ide-run:u1", 60, 3_600_000, expect.any(String));
  });

  it("rejects a request with the wrong content type", async () => {
    expect((await post(valid, { "Content-Type": "text/plain" })).status).toBe(415);
  });

  it("rejects invalid JSON", async () => {
    expect((await post("{nope")).status).toBe(400);
  });

  it("rejects an unsupported language and empty code with a field-level message", async () => {
    const bad = await post({ ...valid, language: "rust" });
    expect(bad.status).toBe(400);
    const empty = await post({ ...valid, code: "  " });
    expect((await empty.json()).error.message).toContain("(code)");
  });

  it("answers 503 and runs nothing when no runner is configured", async () => {
    const response = await post(valid);
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("execution_not_configured");
  });

  it("hands a validated request to the runner and returns its outcome unchanged", async () => {
    const outcome = { status: "finished", exitCode: 0, stdout: "1\n", stderr: "", compileOutput: "", timeMs: 3, memoryKb: 1024 };
    m.run.mockResolvedValue(outcome);
    m.getRunner.mockReturnValue({ run: m.run });
    const response = await post({ language: "cpp", code: "int main(){}" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(outcome);
    expect(m.run).toHaveBeenCalledWith({ language: "cpp", code: "int main(){}", stdin: "" }, expect.any(AbortSignal));
  });

  it("does not leak internal error details", async () => {
    m.getRunner.mockReturnValue({ run: vi.fn().mockRejectedValue(new Error("secret path /srv/worker")) });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await post(valid);
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("secret");
  });
});
