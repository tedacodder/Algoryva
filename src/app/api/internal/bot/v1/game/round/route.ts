import { randomBytes } from "node:crypto";
import { z } from "zod";
import { ApiError, handle, json } from "@/lib/api/errors";
import { MAX_BODY_SMALL, parseWith } from "@/lib/api/http";
import { limitOrThrow } from "@/lib/api/limits";
import { readSignedJson } from "@/lib/telegram/bot-auth";
import { HOUR } from "@/lib/rate-limit";
import { problemset } from "@/lib/codeforces/client";
import { newGame, pickRound, respond } from "@/lib/game/guess-tag";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({ mode: z.enum(["c", "t"]) }).strict();

/** POST /game/round. Starts a Guess the Tag game. Nothing is stored: the game state comes back in the payload. */
export const POST = handle(async (request) => {
  const { mode } = parseWith(bodySchema, await readSignedJson(request, MAX_BODY_SMALL));
  await limitOrThrow("bot-game-round", 600, HOUR);
  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);
  const problems = await problemset(now);
  if (!problems) throw new ApiError(503, "cf_unavailable", "Codeforces is not answering.");
  const seed = randomBytes(2).toString("hex");
  const problem = pickRound(problems, seed);
  if (!problem) throw new ApiError(503, "cf_unavailable", "No suitable problem is available right now.");
  return json(respond(newGame(mode, problem, seed, nowSec), problem, "start", nowSec, 0, null));
});
