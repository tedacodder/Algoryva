import { LANGUAGES, type LanguageId, type LanguageSpec } from "./languages";

export type TokenKind = "plain" | "keyword" | "builtin" | "string" | "number" | "comment" | "meta";
export type Token = { kind: TokenKind; text: string };

type Rule = { source: string; kind: Exclude<TokenKind, "plain"> | "ident" };

const NUMBER = String.raw`\b(?:0[xX][0-9a-fA-F_]+|\d[\d_]*(?:\.\d*)?(?:[eE][+-]?\d+)?[uUlLfFdD]*)\b`;
const DOUBLE_QUOTED = String.raw`"(?:\\.|[^"\\\n])*"?`;
const SINGLE_QUOTED = String.raw`'(?:\\.|[^'\\\n])*'?`;

function rulesFor(lang: LanguageSpec): Rule[] {
  const rules: Rule[] = [];
  if (lang.id === "python") {
    rules.push({ source: String.raw`"""[\s\S]*?(?:"""|$)`, kind: "string" });
    rules.push({ source: String.raw`'''[\s\S]*?(?:'''|$)`, kind: "string" });
    rules.push({ source: String.raw`#[^\n]*`, kind: "comment" });
  } else {
    rules.push({ source: String.raw`/\*[\s\S]*?(?:\*/|$)`, kind: "comment" });
    rules.push({ source: String.raw`//[^\n]*`, kind: "comment" });
  }
  if (lang.id === "cpp") rules.push({ source: String.raw`#[^\n]*`, kind: "meta" });
  rules.push({ source: DOUBLE_QUOTED, kind: "string" });
  rules.push({ source: SINGLE_QUOTED, kind: "string" });
  rules.push({ source: NUMBER, kind: "number" });
  rules.push({ source: String.raw`[A-Za-z_]\w*`, kind: "ident" });
  return rules;
}

type Compiled = { re: RegExp; rules: Rule[]; keywords: Set<string>; builtins: Set<string> };
const cache = new Map<LanguageId, Compiled>();

function compile(lang: LanguageSpec): Compiled {
  const hit = cache.get(lang.id);
  if (hit) return hit;
  const rules = rulesFor(lang);
  // Every rule is a single non-capturing alternative inside its own group, so the matched rule is the group that is set.
  const re = new RegExp(rules.map((r) => `(${r.source})`).join("|"), "g");
  const compiled: Compiled = { re, rules, keywords: new Set(lang.keywords), builtins: new Set(lang.builtins) };
  cache.set(lang.id, compiled);
  return compiled;
}

/**
 * Splits source into coloured tokens for the editor overlay. The token texts always join back to the input exactly,
 * so the overlay lines up character for character with the textarea above it.
 */
export function tokenize(code: string, lang: LanguageSpec = LANGUAGES.python): Token[] {
  const { re, rules, keywords, builtins } = compile(lang);
  const tokens: Token[] = [];
  let last = 0;
  re.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(code)) !== null) {
    const text = match[0];
    if (text.length === 0) {
      re.lastIndex++;
      continue;
    }
    if (match.index > last) tokens.push({ kind: "plain", text: code.slice(last, match.index) });
    const group = match.findIndex((g, i) => i > 0 && g !== undefined);
    const rule = rules[group - 1];
    let kind: TokenKind = rule.kind === "ident" ? "plain" : rule.kind;
    if (rule.kind === "ident") {
      if (keywords.has(text)) kind = "keyword";
      else if (builtins.has(text)) kind = "builtin";
    }
    tokens.push({ kind, text });
    last = match.index + text.length;
  }
  if (last < code.length) tokens.push({ kind: "plain", text: code.slice(last) });
  return tokens;
}
