import { describe, expect, it } from "vitest";
import { LANGUAGE_IDS, LANGUAGES, fileNameFor } from "./languages";

describe("language catalogue", () => {
  it("offers exactly Python, C++ and Java", () => {
    expect(LANGUAGE_IDS).toEqual(["python", "cpp", "java"]);
  });

  it("uses the starter templates from the feature specification", () => {
    expect(LANGUAGES.python.starter).toContain('if __name__ == "__main__":');
    expect(LANGUAGES.cpp.starter).toContain("#include <bits/stdc++.h>");
    expect(LANGUAGES.cpp.starter).toContain("cin.tie(nullptr);");
    expect(LANGUAGES.java.starter).toContain("public class Main");
    expect(LANGUAGES.java.starter).toContain("Scanner sc = new Scanner(System.in);");
  });

  it("names files with the right extension", () => {
    expect(fileNameFor("main", "python")).toBe("main.py");
    expect(fileNameFor("solution", "cpp")).toBe("solution.cpp");
    expect(fileNameFor("Main", "java")).toBe("Main.java");
  });

  it("gives every language at least one snippet and a comment prefix", () => {
    for (const spec of Object.values(LANGUAGES)) {
      expect(spec.snippets.length).toBeGreaterThan(0);
      expect(spec.commentPrefix).toMatch(/^(#|\/\/)$/);
    }
  });
});
