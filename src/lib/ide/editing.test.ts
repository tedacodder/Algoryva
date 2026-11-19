import { describe, expect, it } from "vitest";
import { LANGUAGES } from "./languages";
import {
  findMatches,
  indentLines,
  nextMatch,
  newlineWithIndent,
  replaceEverywhere,
  replaceSelection,
  toggleLineComment,
  typeCharacter,
} from "./editing";

const py = LANGUAGES.python;
const cpp = LANGUAGES.cpp;

describe("indentation", () => {
  it("Tab with no selection inserts one indent unit at the cursor", () => {
    expect(indentLines("ab", 1, 1, "    ", false)).toEqual({ value: "a    b", start: 5, end: 5 });
  });

  it("Tab over a selection indents every covered line, not the newline after the last one", () => {
    const text = "one\ntwo\nthree\n";
    const edit = indentLines(text, 0, 8, "  ", false);
    expect(edit.value).toBe("  one\n  two\nthree\n");
  });

  it("Shift+Tab removes one indent unit, or as much leading space as there is", () => {
    expect(indentLines("    x\n y\nz", 0, 9, "    ", true).value).toBe("x\ny\nz");
  });

  it("Enter keeps the current indent", () => {
    expect(newlineWithIndent("    x = 1", 9, 9, py, "    ").value).toBe("    x = 1\n    ");
  });

  it("Enter after a Python block opener adds one level", () => {
    const edit = newlineWithIndent("def f():", 8, 8, py, "    ");
    expect(edit.value).toBe("def f():\n    ");
    expect(edit.start).toBe(edit.value.length);
  });

  it("Enter between braces in C++ expands onto three lines with the cursor in the middle", () => {
    const edit = newlineWithIndent("int main() {}", 12, 12, cpp, "    ");
    expect(edit.value).toBe("int main() {\n    \n}");
    expect(edit.start).toBe(edit.value.indexOf("\n    \n") + 5);
  });
});

describe("comments", () => {
  it("adds the language's comment prefix to every covered line", () => {
    expect(toggleLineComment("a = 1\nb = 2", 0, 11, py.commentPrefix).value).toBe("# a = 1\n# b = 2");
  });

  it("removes the prefix when every covered line is already commented", () => {
    expect(toggleLineComment("// a\n//   b", 0, 11, "//").value).toBe("a\n  b");
  });

  it("leaves blank lines untouched", () => {
    expect(toggleLineComment("a\n\nb", 0, 4, "//").value).toBe("// a\n\n// b");
  });
});

describe("bracket pairing", () => {
  it("inserts the closing bracket and leaves the cursor between them", () => {
    const edit = typeCharacter("x", 1, 1, "(");
    expect(edit).toEqual({ value: "x()", start: 2, end: 2 });
  });

  it("steps over a closing bracket that is already next to the cursor", () => {
    expect(typeCharacter("f()", 2, 2, ")")).toEqual({ value: "f()", start: 3, end: 3 });
  });

  it("does nothing for ordinary characters or while text is selected", () => {
    expect(typeCharacter("ab", 1, 1, "c")).toBeNull();
    expect(typeCharacter("ab", 0, 1, "(")).toBeNull();
  });
});

describe("find and replace", () => {
  it("finds every non-overlapping, case-sensitive match", () => {
    expect(findMatches("aa Aa aa", "aa")).toEqual([0, 6]);
    expect(findMatches("aaaa", "aa")).toEqual([0, 2]);
    expect(findMatches("abc", "")).toEqual([]);
  });

  it("moves to the next match after the selection and wraps at the end", () => {
    expect(nextMatch("x 1 x 1", "x", 1)).toEqual({ start: 4, end: 5 });
    expect(nextMatch("x 1 x 1", "x", 5)).toEqual({ start: 0, end: 1 });
    expect(nextMatch("abc", "z", 0)).toBeNull();
  });

  it("replaces the selection only when it is exactly the query", () => {
    expect(replaceSelection("foo bar", 0, 3, "foo", "baz")?.value).toBe("baz bar");
    expect(replaceSelection("foo bar", 0, 2, "foo", "baz")).toBeNull();
  });

  it("replaces every occurrence and reports the count", () => {
    expect(replaceEverywhere("a-a-a", "a", "b")).toEqual({ value: "b-b-b", count: 3 });
    expect(replaceEverywhere("abc", "z", "q")).toEqual({ value: "abc", count: 0 });
  });
});
