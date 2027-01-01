import { createHash } from "node:crypto";
import { problemUrl, type CfProblem } from "@/lib/codeforces/pick";
import { hintFor } from "@/lib/game/hints";

/** Standard Codeforces tags. Wrong options are drawn from here, so every distractor is a real tag that could plausibly fit. */
export const GAME_TAGS: readonly string[] = [
  "2-sat", "binary search", "bitmasks", "brute force", "chinese remainder theorem", "combinatorics", "constructive algorithms",
  "data structures", "dfs and similar", "divide and conquer", "dp", "dsu", "expression parsing", "fft", "flows", "games",
  "geometry", "graphs", "greedy", "hashing", "implementation", "interactive", "math", "matrices", "meet-in-the-middle",
  "number theory", "probabilities", "schedules", "shortest paths", "sortings", "string suffix structures", "strings",
  "ternary search", "trees", "two pointers",
];

export const CLASSIC_LIVES = 3;
export const TIMED_SECONDS = 60;
export const TIMED_GRACE_SECONDS = 30;
export const CLASSIC_MAX_SECONDS = 30 * 60;
export const MIN_OPTIONS = 6;
export const MAX_OPTIONS = 8;
export const ROUND_RANGE = { min: 800, max: 2000 } as const;

const BASE_POINTS = 10;
const COMBO_CAP = 5;
const PERFECT_BONUS = 20;
const TIMED_PENALTY = 3;

export type Mode = "c" | "t";
export type Game = {
  mode: Mode;
  contestId: number;
  index: string;
  seed: string;
  found: number; // bit i set = option i is a correct tag the player found
  wrong: number; // bit i set = option i is a wrong tag the player tapped
  combo: number;
  score: number;
  start: number; // unix seconds when the game started
  correct: number;
  attempts: number;
};
export type GameState = "playing" | "won" | "lost" | "timeout";
export type Outcome = "start" | "correct" | "wrong" | "repeat" | "round_clear" | "finished" | "bad_index";
export type Option = { label: string; status: "open" | "found" | "wrong" | "missed" };
export type View = {
  state: GameState;
  mode: Mode;
  title: string;
  rating: number;
  url: string; // empty while playing, so the problem cannot be looked up from the board
  hint: string | null;
  options: Option[];
  total: number;
  found: number;
  remaining: number;
  lives: number | null;
  timeLeft: number | null;
  score: number;
  combo: number;
  correct: number;
  attempts: number;
  accuracy: number;
  feedback: Outcome;
  delta: number;
  tapped: string | null;
  perfect: boolean;
};
export type Step = { outcome: Outcome; game: Game; options: string[]; tapped: string | null };

const digest = (text: string) => createHash("sha256").update(text).digest();
const below = (seed: string, n: number) => (n <= 0 ? 0 : digest(seed).readUInt32BE(0) % n);
const popcount = (n: number) => {
  let count = 0;
  for (let x = n; x; x &= x - 1) count++;
  return count;
};

/** Deterministic shuffle, so the same seed always gives the same board. */
export function shuffle<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = below(`${seed}:${i}`, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The board for a round: every real tag, padded with plausible distractors, in a seeded order. */
export function optionsFor(tags: readonly string[], seed: string): string[] {
  const answers = [...new Set(tags)];
  const total = Math.min(MAX_OPTIONS, Math.max(MIN_OPTIONS, answers.length + 3));
  const distractors = shuffle(
    GAME_TAGS.filter((t) => !answers.includes(t)),
    `${seed}:d`,
  ).slice(0, Math.max(0, total - answers.length));
  return shuffle([...answers, ...distractors], `${seed}:o`);
}

/** Only problems with a rating and 1 to 5 tags are used, so every answer can be checked. */
export function pickRound(problems: readonly CfProblem[], seed: string, range = ROUND_RANGE): CfProblem | null {
  const pool = problems
    .filter(
      (p) =>
        typeof p.rating === "number" && p.rating >= range.min && p.rating <= range.max && p.index.length > 0 && p.tags.length >= 1 && p.tags.length <= 5,
    )
    .sort((a, b) => `${a.contestId}${a.index}`.localeCompare(`${b.contestId}${b.index}`));
  if (pool.length === 0) return null;
  return pool[below(seed, pool.length)];
}

export const findProblem = (problems: readonly CfProblem[], contestId: number, index: string) =>
  problems.find((p) => p.contestId === contestId && p.index === index) ?? null;

export const nextSeed = (seed: string) => digest(`next:${seed}`).subarray(0, 2).toString("hex");

export function newGame(mode: Mode, problem: Pick<CfProblem, "contestId" | "index">, seed: string, nowSec: number): Game {
  return { mode, contestId: problem.contestId, index: problem.index, seed, found: 0, wrong: 0, combo: 0, score: 0, start: nowSec, correct: 0, attempts: 0 };
}

// The state travels inside the button data (Telegram allows 64 bytes), so play needs no database.
const toB36 = (n: number) => n.toString(36);
export function encodeGame(g: Game): string {
  return ["1", String(g.contestId), g.index, g.seed, g.mode, toB36(g.found), toB36(g.wrong), toB36(g.combo), toB36(g.score), toB36(g.start), toB36(g.correct), toB36(g.attempts)].join(".");
}

const PAYLOAD = /^1\.(\d{1,6})\.([A-Z][0-9A-Z]{0,2})\.([0-9a-f]{4})\.([ct])\.([0-9a-z]{1,3})\.([0-9a-z]{1,3})\.([0-9a-z]{1,2})\.([0-9a-z]{1,4})\.([0-9a-z]{1,7})\.([0-9a-z]{1,3})\.([0-9a-z]{1,3})$/;

export function decodeGame(payload: string): Game | null {
  const m = PAYLOAD.exec(payload);
  if (!m) return null;
  const num = (s: string) => parseInt(s, 36);
  const game: Game = {
    mode: m[4] as Mode,
    contestId: Number(m[1]),
    index: m[2],
    seed: m[3],
    found: num(m[5]),
    wrong: num(m[6]),
    combo: num(m[7]),
    score: num(m[8]),
    start: num(m[9]),
    correct: num(m[10]),
    attempts: num(m[11]),
  };
  if (game.found >= 1 << MAX_OPTIONS || game.wrong >= 1 << MAX_OPTIONS || (game.found & game.wrong) !== 0) return null;
  return game;
}

export function expiredAt(g: Game, nowSec: number): boolean {
  const limit = g.mode === "t" ? TIMED_SECONDS + TIMED_GRACE_SECONDS : CLASSIC_MAX_SECONDS;
  return nowSec - g.start > limit;
}

const allFound = (g: Game, tags: readonly string[], options: readonly string[]) => {
  const answers = new Set(tags);
  return options.every((o, i) => !answers.has(o) || (g.found & (1 << i)) !== 0);
};

function stateOf(g: Game, tags: readonly string[], options: readonly string[], nowSec: number): GameState {
  if (g.mode === "t" && nowSec - g.start > TIMED_SECONDS) return "timeout";
  if (g.mode === "c") {
    if (popcount(g.wrong) >= CLASSIC_LIVES) return "lost";
    if (allFound(g, tags, options)) return "won";
  }
  return "playing";
}

/** Applies one tap. Finished games and repeated taps change nothing, so a duplicate callback is harmless. */
export function applyTap(g: Game, tags: readonly string[], index: number, nowSec: number): Step {
  const options = optionsFor(tags, g.seed);
  if (stateOf(g, tags, options, nowSec) !== "playing") return { outcome: "finished", game: g, options, tapped: null };
  if (!Number.isInteger(index) || index < 0 || index >= options.length) return { outcome: "bad_index", game: g, options, tapped: null };

  const bit = 1 << index;
  const tapped = options[index];
  if ((g.found | g.wrong) & bit) return { outcome: "repeat", game: g, options, tapped };

  const answers = new Set(tags);
  const attempts = g.attempts + 1;
  if (answers.has(tapped)) {
    const combo = g.combo + 1;
    const found = g.found | bit;
    let game: Game = { ...g, found, combo, score: g.score + BASE_POINTS + 2 * Math.min(combo, COMBO_CAP), correct: g.correct + 1, attempts };
    if (!allFound(game, tags, options)) return { outcome: "correct", game, options, tapped };
    if (g.mode === "c") {
      if (g.wrong === 0) game = { ...game, score: game.score + PERFECT_BONUS };
      return { outcome: "finished", game, options, tapped };
    }
    return { outcome: "round_clear", game, options, tapped };
  }

  const wrong = g.wrong | bit;
  const score = g.mode === "t" ? Math.max(0, g.score - TIMED_PENALTY) : g.score;
  return { outcome: "wrong", game: { ...g, wrong, combo: 0, attempts, score }, options, tapped };
}

export function viewOf(g: Game, problem: CfProblem, options: readonly string[], outcome: Outcome, nowSec: number, delta: number, tapped: string | null): View {
  const tags = problem.tags;
  const state = stateOf(g, tags, options, nowSec);
  const over = state !== "playing";
  const answers = new Set(tags);
  const found = popcount(g.found);
  return {
    state,
    mode: g.mode,
    title: over ? problem.name : "",
    rating: problem.rating ?? 0,
    url: over ? problemUrl(problem) : "",
    hint: state === "playing" ? hintFor(g.contestId, g.index) : null,
    options: options.map((label, i) => {
      const bit = 1 << i;
      if (g.found & bit) return { label, status: "found" };
      if (g.wrong & bit) return { label, status: "wrong" };
      if (over && answers.has(label)) return { label, status: "missed" };
      return { label, status: "open" };
    }),
    total: answers.size,
    found,
    remaining: answers.size - found,
    lives: g.mode === "c" ? Math.max(0, CLASSIC_LIVES - popcount(g.wrong)) : null,
    timeLeft: g.mode === "t" ? Math.max(0, TIMED_SECONDS - (nowSec - g.start)) : null,
    score: g.score,
    combo: g.combo,
    correct: g.correct,
    attempts: g.attempts,
    accuracy: g.attempts ? Math.round((100 * g.correct) / g.attempts) : 0,
    feedback: outcome,
    delta,
    tapped,
    perfect: state === "won" && g.wrong === 0,
  };
}

/** The payload and the view for one step. The route uses this for every response. */
export function respond(g: Game, problem: CfProblem, outcome: Outcome, nowSec: number, delta: number, tapped: string | null) {
  const options = optionsFor(problem.tags, g.seed);
  return { payload: encodeGame(g), view: viewOf(g, problem, options, outcome, nowSec, delta, tapped) };
}
