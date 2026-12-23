import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CloudStudio } from "./CloudStudio";
import { LANGUAGE_LIST, LANGUAGES } from "@/lib/ide/languages";
import { tokenize } from "@/lib/ide/highlight";

vi.mock("next/link", () => ({
  default: (props: { href: string; children?: unknown }) => createElement("a", { href: props.href }, props.children as never),
}));

const plain = (html: string) =>
  html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

describe("Cloud Studio renders its shell before any browser state is read", () => {
  const html = plain(renderToString(createElement(CloudStudio)));

  it("shows the language choices and the run control", () => {
    for (const spec of LANGUAGE_LIST) expect(html).toContain(spec.label);
    expect(html).toContain("Run");
    expect(html).toContain("Insert snippet");
  });

  it("has a labelled output panel with honest empty states", () => {
    expect(html).toContain("Output panels");
    expect(html).toContain("Loading your workspace");
  });

  it("exposes the resize separator and the status bar", () => {
    expect(html).toContain('aria-label="Resize output panel"');
    expect(html).toContain("Ln 1, Col 1");
  });

  it("does not show a fabricated execution result", () => {
    expect(html).not.toMatch(/Finished in \d+ms/);
    expect(html).not.toMatch(/Exit Code: 0/);
  });
});

describe("the syntax overlay matches each starter exactly", () => {
  for (const spec of Object.values(LANGUAGES)) {
    it(`${spec.id} starter round-trips through the tokenizer`, () => {
      expect(tokenize(spec.starter, spec).map((t) => t.text).join("")).toBe(spec.starter);
    });
  }
});
