import { describe, expect, it } from "vitest";
import { MAX_CODE_BYTES, MAX_STDIN_BYTES } from "./limits";
import { runOutcomeSchema, runRequestSchema } from "./run-contract";

describe("run request", () => {
  it("accepts a supported language with code, and defaults the input to empty", () => {
    expect(runRequestSchema.parse({ language: "python", code: "print(1)" })).toEqual({ language: "python", code: "print(1)", stdin: "" });
  });

  it("rejects an unsupported language", () => {
    expect(runRequestSchema.safeParse({ language: "rust", code: "fn main(){}" }).success).toBe(false);
  });

  it("rejects empty or whitespace-only code without echoing it", () => {
    const result = runRequestSchema.safeParse({ language: "cpp", code: "   \n" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe("is empty");
  });

  it("limits the source size in bytes, not characters", () => {
    expect(runRequestSchema.safeParse({ language: "cpp", code: "é".repeat(MAX_CODE_BYTES / 2) }).success).toBe(true);
    expect(runRequestSchema.safeParse({ language: "cpp", code: "é".repeat(MAX_CODE_BYTES / 2 + 1) }).success).toBe(false);
  });

  it("limits the input size", () => {
    expect(runRequestSchema.safeParse({ language: "python", code: "x", stdin: "a".repeat(MAX_STDIN_BYTES + 1) }).success).toBe(false);
  });
});

describe("run outcome", () => {
  it("accepts a finished run with every field", () => {
    const outcome = { status: "finished", exitCode: 0, stdout: "3\n", stderr: "", compileOutput: "", timeMs: 12, memoryKb: 2048 };
    expect(runOutcomeSchema.parse(outcome)).toEqual(outcome);
  });

  it("rejects an unknown status, so a malformed response is never shown as a result", () => {
    expect(runOutcomeSchema.safeParse({ status: "accepted", exitCode: 0, stdout: "", stderr: "", compileOutput: "", timeMs: null, memoryKb: null }).success).toBe(false);
  });
});
