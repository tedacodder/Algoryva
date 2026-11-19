import type { LanguageSpec } from "./languages";

/** A pure result: the new document and the selection to show afterwards. */
export type Edit = { value: string; start: number; end: number };

const BRACKET_PAIRS: Record<string, string> = { "(": ")", "[": "]", "{": "}" };

function lineStartOf(value: string, index: number): number {
  return index <= 0 ? 0 : value.lastIndexOf("\n", index - 1) + 1;
}

function lineEndOf(value: string, index: number): number {
  const at = value.indexOf("\n", index);
  return at === -1 ? value.length : at;
}

/** Whole lines covered by a selection. A selection that ends just after a newline does not include the next line. */
function linesCovered(value: string, start: number, end: number): { from: number; to: number } {
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
  return { from: lineStartOf(value, start), to: lineEndOf(value, last) };
}

export function insertText(value: string, start: number, end: number, text: string): Edit {
  const at = start + text.length;
  return { value: value.slice(0, start) + text + value.slice(end), start: at, end: at };
}

/** Rewrites each covered line. The selection then spans the rewritten lines. */
export function mapLines(value: string, start: number, end: number, transform: (line: string) => string): Edit {
  const { from, to } = linesCovered(value, start, end);
  const replacement = value.slice(from, to).split("\n").map(transform).join("\n");
  return { value: value.slice(0, from) + replacement + value.slice(to), start: from, end: from + replacement.length };
}

/** Tab with no selection inserts one indent unit. With a selection, or with Shift+Tab, it changes whole lines. */
export function indentLines(value: string, start: number, end: number, unit: string, outdent: boolean): Edit {
  if (!outdent && start === end) return insertText(value, start, end, unit);
  return mapLines(value, start, end, (line) => {
    if (!outdent) return line === "" ? line : unit + line;
    if (line.startsWith(unit)) return line.slice(unit.length);
    if (line.startsWith("\t")) return line.slice(1);
    const spaces = line.match(/^ +/)?.[0].length ?? 0;
    return line.slice(Math.min(spaces, unit.length));
  });
}

/** Enter keeps the current indent, adds one level after a block opener, and expands `{|}` onto three lines in C-like code. */
export function newlineWithIndent(value: string, start: number, end: number, lang: LanguageSpec, unit: string): Edit {
  const lineStart = lineStartOf(value, start);
  const lineText = value.slice(lineStart, lineEndOf(value, start));
  const indent = lineText.match(/^[ \t]*/)?.[0] ?? "";
  const before = value.slice(lineStart, start);
  const opens = lang.opensBlock.test(before);
  const between = start === end && lang.id !== "python" && value[start - 1] === "{" && value[end] === "}";
  if (between) {
    const text = `\n${indent}${unit}\n${indent}`;
    const cursor = start + 1 + indent.length + unit.length;
    return { value: value.slice(0, start) + text + value.slice(end), start: cursor, end: cursor };
  }
  const text = `\n${indent}${opens ? unit : ""}`;
  return insertText(value, start, end, text);
}

/** Toggles a line comment on every covered line. Blank lines are left alone. */
export function toggleLineComment(value: string, start: number, end: number, prefix: string): Edit {
  const { from, to } = linesCovered(value, start, end);
  const lines = value.slice(from, to).split("\n").filter((line) => line.trim() !== "");
  const allCommented = lines.length > 0 && lines.every((line) => line.trimStart().startsWith(prefix));
  return mapLines(value, start, end, (line) => {
    if (line.trim() === "") return line;
    const indent = line.match(/^[ \t]*/)?.[0] ?? "";
    const rest = line.slice(indent.length);
    if (allCommented) {
      const after = rest.slice(prefix.length);
      return indent + (after.startsWith(" ") ? after.slice(1) : after);
    }
    return `${indent}${prefix} ${rest}`;
  });
}

/**
 * Typing an opening bracket inserts its closing partner and leaves the cursor between them. Typing a closing bracket
 * that is already next to the cursor steps over it. Returns null for anything else, so the browser handles the key.
 */
export function typeCharacter(value: string, start: number, end: number, ch: string): Edit | null {
  if (start !== end) return null;
  if (BRACKET_PAIRS[ch]) {
    const next = value.slice(0, start) + ch + BRACKET_PAIRS[ch] + value.slice(end);
    return { value: next, start: start + 1, end: start + 1 };
  }
  if (Object.values(BRACKET_PAIRS).includes(ch) && value[start] === ch) {
    return { value, start: start + 1, end: start + 1 };
  }
  return null;
}

export function findMatches(value: string, query: string): number[] {
  if (!query) return [];
  const found: number[] = [];
  let at = value.indexOf(query);
  while (at !== -1) {
    found.push(at);
    at = value.indexOf(query, at + query.length);
  }
  return found;
}

/** The next match after `from`, wrapping to the top of the document. Case-sensitive, like competitive-programming diffs. */
export function nextMatch(value: string, query: string, from: number): { start: number; end: number } | null {
  if (!query) return null;
  let at = value.indexOf(query, from);
  if (at === -1) at = value.indexOf(query);
  return at === -1 ? null : { start: at, end: at + query.length };
}

/** Replaces the selection only when it is exactly one match. Otherwise returns null so the caller finds the next match first. */
export function replaceSelection(value: string, start: number, end: number, query: string, replacement: string): Edit | null {
  if (!query || value.slice(start, end) !== query) return null;
  return insertText(value, start, end, replacement);
}

/** Replaces every match in one pass. The caller decides where the selection goes afterwards. */
export function replaceEverywhere(value: string, query: string, replacement: string): { value: string; count: number } {
  const count = findMatches(value, query).length;
  return { value: count === 0 ? value : value.split(query).join(replacement), count };
}
