import { ApiError, handle, json } from "@/lib/api/errors";
import { parseWith, readJson } from "@/lib/api/http";
import { limitOrThrow } from "@/lib/api/limits";
import { getCurrentUser } from "@/lib/auth/session";
import { MAX_RUN_BODY_BYTES, RUN_LIMIT } from "@/lib/ide/limits";
import { runRequestSchema } from "@/lib/ide/run-contract";
import { getRunner } from "@/lib/ide/runner";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/ide/run with { language, code, stdin }. Signed-in users only. The request is validated here, then handed to a
 * sandboxed runner. Without a configured runner the answer is 503. Code is never executed in this process.
 */
export const POST = handle(async (request) => {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "unauthorized", "Log in to run code.");
  await limitOrThrow(`ide-run:${user.id}`, RUN_LIMIT.max, RUN_LIMIT.windowMs, "You are running code too often. Try again later.");
  const input = parseWith(runRequestSchema, await readJson(request, MAX_RUN_BODY_BYTES));
  const runner = getRunner();
  if (!runner) {
    throw new ApiError(503, "execution_not_configured", "Code execution is not enabled on this server yet. Your code and input are still saved in this browser.");
  }
  return json(await runner.run(input, request.signal));
});
