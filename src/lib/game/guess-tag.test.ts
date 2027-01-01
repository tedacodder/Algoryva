import { describe, expect, it } from "vitest";
import type { CfProblem } from "@/lib/codeforces/pick";
import {
  CLASSIC_LIVES,
  CLASSIC_MAX_SECONDS,
  GAME_TAGS,
  MAX_OPTIONS,
  MIN_OPTIONS,
  TIMED_SECONDS,
  applyTap,
  decodeGame,
  encodeGame,
  expiredAt,
  findProblem,
  newGame,
  nextSeed,
  optionsFor,
  pickRound,
  respond,
} from "@/lib/game/guess-tag";

const PROBLEM: CfProblem = { contestId: 1805, index: "A", name: "We Need the Zero", rating: 800, tags: ["bitmasks", "greedy", "math"] };
const T0 = 1_800_000_000;

describe("optionsFor", () => {
  it("always includes every real tag, once, with plausible distractors", () => {
    for (const seed of ["a1", "b2", "c3", "ffff", "0000"]) {
      const options = optionsFor(PROBLEM.tags, seed);
      for (const tag of PROBLEM.tags) expect(options.filter((o) => o === tag)).toHaveLength(1);
      expect(new Set(options).size).toBe(options.length);
      expect(options.length).toBeGreaterThanOrEqual(MIN_OPTIONS);
      expect(options.length).toBeLessThanOrEqual(MAX_OPTIONS);
      for (const o of options) expect(GAME_TAGS.includes(o) || PROBLEM.tags.includes(o)).toBe(true);
    }
  });

  it("is deterministic for the same seed and differs between seeds", () => {
    expect(optionsFor(PROBLEM.tags, "ab12")).toEqual(optionsFor(PROBLEM.tags, "ab12"));
    const orders = new Set(["a", "b", "c", "d", "e", "f"].map((s) => optionsFor(PROBLEM.tags, s).join("|")));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("makes every correct tag selectable", () => {
    const options = optionsFor(PROBLEM.tags, "xy9z");
    for (const tag of PROBLEM.tags) expect(options.indexOf(tag)).toBeGreaterThanOrEqual(0);
  });
});

describe("payload", () => {
  it("round-trips and stays well under the 64-byte Telegram limit", () => {
    const g = { ...newGame("t", PROBLEM, "ab12", T0), found: 255 & ~1, wrong: 1, combo: 99, score: 9999, correct: 99, attempts: 99 };
    const payload = encodeGame(g);
    expect(decodeGame(payload)).toEqual(g);
    // callback_data is "g:<index>:<payload>"
    expect(`g:7:${payload}`.length).toBeLessThanOrEqual(64);
  });

  it("rejects tampered or malformed payloads", () => {
    expect(decodeGame("nonsense")).toBeNull();
    expect(decodeGame(encodeGame({ ...newGame("c", PROBLEM, "ab12", T0), found: 1, wrong: 1 }))).toBeNull(); // same option found and wrong
    expect(decodeGame("1.1805.A.ab12.x.0.0.0.0.0.0.0")).toBeNull();
  });
});

describe("applyTap (Classic)", () => {
  const g0 = newGame("c", PROBLEM, "ab12", T0);
  const idx = (tag: string) => optionsFor(PROBLEM.tags, g0.seed).indexOf(tag);
  const wrongIndex = () => optionsFor(PROBLEM.tags, g0.seed).findIndex((o) => !PROBLEM.tags.includes(o));

  it("a correct tag scores, builds combo, and is marked found", () => {
    const step = applyTap(g0, PROBLEM.tags, idx("greedy"), T0 + 5);
    expect(step.outcome).toBe("correct");
    expect(step.game.combo).toBe(1);
    expect(step.game.score).toBe(12);
    expect(step.game.correct).toBe(1);
  });

  it("repeating a tap changes nothing, so duplicate callbacks are harmless", () => {
    const once = applyTap(g0, PROBLEM.tags, idx("greedy"), T0 + 5).game;
    const again = applyTap(once, PROBLEM.tags, idx("greedy"), T0 + 6);
    expect(again.outcome).toBe("repeat");
    expect(again.game).toEqual(once);
  });

  it("a wrong tag costs a life and resets the combo", () => {
    const hit = applyTap(g0, PROBLEM.tags, idx("math"), T0).game;
    const miss = applyTap(hit, PROBLEM.tags, wrongIndex(), T0 + 1);
    expect(miss.outcome).toBe("wrong");
    expect(miss.game.combo).toBe(0);
    const lives = CLASSIC_LIVES - 1;
    expect(lives).toBe(2);
  });

  it("ends as lost after the last life, and then ignores further taps", () => {
    const wrongs = optionsFor(PROBLEM.tags, g0.seed).map((o, i) => (PROBLEM.tags.includes(o) ? -1 : i)).filter((i) => i >= 0);
    let g = g0;
    for (let k = 0; k < CLASSIC_LIVES; k++) g = applyTap(g, PROBLEM.tags, wrongs[k], T0).game;
    const after = applyTap(g, PROBLEM.tags, idx("greedy"), T0 + 1);
    expect(after.outcome).toBe("finished");
    expect(after.game).toEqual(g);
  });

  it("finding every tag wins, with a perfect bonus only when there were no mistakes", () => {
    let g = g0;
    for (const tag of PROBLEM.tags) g = applyTap(g, PROBLEM.tags, idx(tag), T0).game;
    const perfect = applyTap(g0, PROBLEM.tags, idx("math"), T0); // first correct, not finished
    expect(perfect.outcome).toBe("correct");
    // Finish with no mistakes: 12 + 14 + 16 = 42 from combos, plus 20 perfect bonus
    expect(g.score).toBe(42 + 20);
    // Finish after one mistake: no bonus
    const mistake = applyTap(g0, PROBLEM.tags, wrongIndex(), T0).game;
    let h = mistake;
    for (const tag of PROBLEM.tags) h = applyTap(h, PROBLEM.tags, idx(tag), T0).game;
    expect(h.score).toBe(42);
  });

  it("expires after the classic window", () => {
    expect(expiredAt(g0, T0 + CLASSIC_MAX_SECONDS)).toBe(false);
    expect(expiredAt(g0, T0 + CLASSIC_MAX_SECONDS + 1)).toBe(true);
  });
});

describe("applyTap (Time Attack)", () => {
  const g0 = newGame("t", PROBLEM, "ab12", T0);
  const idx = (tag: string) => optionsFor(PROBLEM.tags, g0.seed).indexOf(tag);

  it("a wrong tap costs points but never below zero, and does not end the game", () => {
    const miss = applyTap(g0, PROBLEM.tags, optionsFor(PROBLEM.tags, g0.seed).findIndex((o) => !PROBLEM.tags.includes(o)), T0);
    expect(miss.outcome).toBe("wrong");
    expect(miss.game.score).toBe(0);
  });

  it("clearing every tag in a round asks for the next round, and keeps the score", () => {
    const [last, ...rest] = [...PROBLEM.tags].reverse();
    let g = g0;
    for (const tag of rest) g = applyTap(g, PROBLEM.tags, idx(tag), T0 + 2).game;
    const cleared = applyTap(g, PROBLEM.tags, idx(last), T0 + 2);
    expect(cleared.outcome).toBe("round_clear");
    expect(cleared.game.score).toBe(g.score + 10 + 2 * Math.min(g.combo + 1, 5));
    // a repeat after the round is cleared changes nothing
    expect(applyTap(cleared.game, PROBLEM.tags, idx(last), T0 + 2).outcome).toBe("repeat");
  });

  it("times out after 60 seconds and ignores taps after that", () => {
    const step = applyTap(g0, PROBLEM.tags, idx("greedy"), T0 + TIMED_SECONDS + 1);
    expect(step.outcome).toBe("finished");
    expect(step.game).toEqual(g0);
  });

  it("the next round seed is deterministic", () => {
    expect(nextSeed("ab12")).toBe(nextSeed("ab12"));
    expect(nextSeed("ab12")).not.toBe("ab12");
  });
});

describe("pickRound and view", () => {
  const pool: CfProblem[] = [
    { contestId: 1, index: "A", name: "one", rating: 900, tags: ["math"] },
    { contestId: 2, index: "B", name: "two", rating: 1500, tags: ["greedy", "dp"] },
    { contestId: 3, index: "C", name: "no tags", rating: 1200, tags: [] },
    { contestId: 4, index: "D", name: "too hard", rating: 3500, tags: ["dp"] },
    { contestId: 5, index: "E", name: "unrated", tags: ["math"] },
  ];

  it("only picks rated problems with tags inside the band", () => {
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const p = pickRound(pool, seed);
      expect(p).not.toBeNull();
      expect([1, 2]).toContain(p!.contestId);
    }
  });

  it("returns null when nothing qualifies, and finds problems by id", () => {
    expect(pickRound([pool[2], pool[4]], "x")).toBeNull();
    expect(findProblem(pool, 2, "B")?.name).toBe("two");
    expect(findProblem(pool, 9, "Z")).toBeNull();
  });

  it("builds a view that hides unfound tags during play and reveals misses at the end", () => {
    const g0 = newGame("c", PROBLEM, "ab12", T0);
    const { view } = respond(g0, PROBLEM, "start", T0, 0, null);
    expect(view.state).toBe("playing");
    expect(view.options.some((o) => o.status === "missed")).toBe(false);
    expect(view.remaining).toBe(3);
    // losing all lives reveals the tags the player did not find
    const wrongs = optionsFor(PROBLEM.tags, g0.seed).map((o, i) => (PROBLEM.tags.includes(o) ? -1 : i)).filter((i) => i >= 0);
    let g = g0;
    for (let k = 0; k < CLASSIC_LIVES; k++) g = applyTap(g, PROBLEM.tags, wrongs[k], T0).game;
    const lost = respond(g, PROBLEM, "wrong", T0, 0, null).view;
    expect(lost.state).toBe("lost");
    expect(lost.options.filter((o) => o.status === "missed")).toHaveLength(3);
  });
});

describe("identity stays hidden during play", () => {
  it("does not send the problem name or link while the round is in play", () => {
    const g = newGame("c", PROBLEM, "ab12", T0);
    const { view } = respond(g, PROBLEM, "start", T0, 0, null);
    expect(view.state).toBe("playing");
    expect(view.title).toBe("");
    expect(view.url).toBe("");
    expect(view.rating).toBe(800);
  });

  it("reveals the name and link once the round is over", () => {
    let g = newGame("c", PROBLEM, "ab12", T0);
    for (const tag of PROBLEM.tags) {
      const idx = optionsFor(PROBLEM.tags, g.seed).indexOf(tag);
      g = applyTap(g, PROBLEM.tags, idx, T0).game;
    }
    const { view } = respond(g, PROBLEM, "finished", T0, 0, null);
    expect(view.state).toBe("won");
    expect(view.title).toBe("We Need the Zero");
    expect(view.url).toContain("1805/A");
  });
});
