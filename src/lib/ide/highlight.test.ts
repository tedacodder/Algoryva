import { describe, expect, it } from "vitest";
import { LANGUAGES, type LanguageId } from "./languages";
import { tokenize, type TokenKind } from "./highlight";

const kinds = (code: string, id: LanguageId) => tokenize(code, LANGUAGES[id]).filter((t) => t.kind !== "plain").map((t) => [t.kind, t.text]);

describe("tokenize", () => {
  const samples: [LanguageId, string][] = [
    ["python", 'import sys\n\ndef solve():\n    print("hi\\n", 3.5)  # done\n    s = """multi\nline"""\n'],
    ["cpp", '#include <bits/stdc++.h>\nint main() { /* block\ncomment */ cout << "x" << \'c\' << 0x1F; }\n'],
    ["java", 'public class Main { // line\n  String s = "a\\"b"; long n = 10L; }\n'],
  ];
  for (const [id, code] of samples) {
    it(`joins back to the exact input for ${id}`, () => {
      expect(tokenize(code, LANGUAGES[id]).map((t) => t.text).join("")).toBe(code);
    });
  }

  it("colours Python keywords, builtins, strings, numbers and comments", () => {
    const found = kinds('def f(x):  # note\n    return len("a") + 3.5\n', "python");
    expect(found).toContainEqual(["keyword", "def"]);
    expect(found).toContainEqual(["keyword", "return"]);
    expect(found).toContainEqual(["builtin", "len"]);
    expect(found).toContainEqual(["string", '"a"']);
    expect(found).toContainEqual(["number", "3.5"]);
    expect(found).toContainEqual(["comment", "# note"]);
  });

  it("treats a # line as a preprocessor directive in C++, not a comment", () => {
    const found = kinds("#include <vector>\n// tail\n", "cpp");
    expect(found).toContainEqual(["meta", "#include <vector>"]);
    expect(found).toContainEqual(["comment", "// tail"]);
  });

  it("colours C++ and Java keywords, not identifiers that merely contain them", () => {
    const cppFound = kinds("int integer = 0;", "cpp");
    expect(cppFound).toContainEqual(["keyword", "int"]);
    expect(cppFound.map((t) => t[1])).not.toContain("integer");
    const javaFound = kinds("public static void main", "java") as [TokenKind, string][];
    expect(javaFound.filter((t) => t[0] === "keyword").map((t) => t[1])).toEqual(["public", "static", "void"]);
  });

  it("keeps an unterminated string or comment from swallowing the rest of the file", () => {
    const tokens = tokenize('x = "open\ny = 1', LANGUAGES.python);
    expect(tokens.map((t) => t.text).join("")).toBe('x = "open\ny = 1');
    expect(tokens.filter((t) => t.kind === "number").map((t) => t.text)).toEqual(["1"]);
  });
});
