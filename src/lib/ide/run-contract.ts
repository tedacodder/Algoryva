import { z } from "zod";
import { LANGUAGE_IDS } from "./languages";
import { MAX_CODE_BYTES, MAX_STDIN_BYTES, utf8Bytes } from "./limits";

/** The request body for POST /api/ide/run. Shared by the route, the browser client and the tests. */
export const runRequestSchema = z.object({
  language: z.enum(LANGUAGE_IDS),
  code: z
    .string()
    .refine((code) => code.trim().length > 0, "is empty")
    .refine((code) => utf8Bytes(code) <= MAX_CODE_BYTES, `is larger than ${MAX_CODE_BYTES / 1024} KiB`),
  stdin: z
    .string()
    .default("")
    .refine((stdin) => utf8Bytes(stdin) <= MAX_STDIN_BYTES, `is larger than ${MAX_STDIN_BYTES / 1024} KiB`),
});

export type RunRequest = z.output<typeof runRequestSchema>;

export const RUN_STATUSES = ["finished", "compile_error", "runtime_error", "time_limit", "memory_limit", "output_limit"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** What a runner reports for one run. Only a real runner produces this; the server never invents an outcome. */
export const runOutcomeSchema = z.object({
  status: z.enum(RUN_STATUSES),
  exitCode: z.number().int().nullable(),
  stdout: z.string(),
  stderr: z.string(),
  compileOutput: z.string(),
  timeMs: z.number().nullable(),
  memoryKb: z.number().nullable(),
});

export type RunOutcome = z.infer<typeof runOutcomeSchema>;
