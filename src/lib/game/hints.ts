/**
 * Short, original hints for Guess the Tag, keyed by Codeforces problem ("<contestId><index>", for example "1805A").
 * A hint is a clue about the idea of the problem, never a copy of its statement. Each one should be reviewed before it is added.
 * Problems without a hint are still played; they just show the rating.
 */
export const GAME_HINTS: Readonly<Record<string, string>> = {};

export const hintFor = (contestId: number, index: string): string | null => GAME_HINTS[`${contestId}${index}`] ?? null;
