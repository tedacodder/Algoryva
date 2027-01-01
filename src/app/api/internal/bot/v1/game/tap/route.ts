import { z } from "zod";
import { ApiError, handle, json } from "@/lib/api/errors";
import { MAX_BODY_SMALL, parseWith } from "@/lib/api/http";
import { limitOrThrow } from "@/lib/api/limits";
import { readSignedJson } from "@/lib/telegram/bot-auth";
import { HOUR } from "@/lib/rate-limit";
import { problemset } from "@/lib/codeforces/client";
import { MAX_OPTIONS, applyTap, decodeGame, expiredAt, findProblem, nextSeed, pickRound, respond } from "@/lib/game/guess-tag";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z
  .object({ payload: z.string().min(10).max(80), index: z.number().int().min(0).max(MAX_OPTIONS - 1) })
  .strict();

/** POST /game/tap. Applies one guess to the game in the payload and returns the new payload and view. */
export const POST = handle(async (request) => {
  const { payload, index } = parseWith(bodySchema, await readSignedJson(request, MAX_BODY_SMALL));
  await limitOrThrow("bot-game-tap", 3000, HOUR);
  const game = decodeGame(payload);
  if (!game) throw new ApiError(400, "invalid_request", "That game is not valid.");
  const now = new Date();
  const nowSec = Math.floor(now.getTime() / 1000);
  if (expiredAt(game, nowSec)) throw new ApiError(410, "game_expired", "This game has expired.");
  const problems = await problemset(now);
  if (!problems) throw new ApiError(503, "cf_unavailable", "Codeforces is not answering.");
  const problem = findProblem(problems, game.contestId, game.index);
  if (!problem) throw new ApiError(410, "game_expired", "That problem is no longer available.");

  const step = applyTap(game, problem.tags, index, nowSec);
  if (step.outcome === "bad_index") throw new ApiError(400, "invalid_request", "That button is not valid.");
  const delta = step.game.score - game.score;

  if (step.outcome === "round_clear") {
    // Time Attack keeps its score and timer, and moves on to a new problem.
    const seed = nextSeed(game.seed);
    const next = pickRound(problems, seed);
    if (!next) throw new ApiError(503, "cf_unavailable", "No suitable problem is available right now.");
    const following = { ...step.game, contestId: next.contestId, index: next.index, seed, found: 0, wrong: 0 };
    return json(respond(following, next, "round_clear", nowSec, delta, step.tapped));
  }
  return json(respond(step.game, problem, step.outcome, nowSec, delta, step.tapped));
});
