import { describe, expect, it } from "vitest";
import { LANGUAGES } from "./languages";
import { MAX_FILES, MAX_STORED_FILE_CHARS } from "./limits";
import {
  addFile,
  changeContent,
  changeLanguage,
  cleanBaseName,
  closeTab,
  createDefaultWorkspace,
  isUntouchedStarter,
  openFile,
  parseWorkspace,
  removeFile,
  renameFile,
  resetFile,
  setPanelHeight,
  PANEL_MAX_HEIGHT,
  PANEL_MIN_HEIGHT,
  type IdeWorkspace,
} from "./workspace";

let counter = 0;
const makeId = () => `id${++counter}`;
const fresh = (): IdeWorkspace => { counter = 0; return createDefaultWorkspace(makeId); };

function mustOk<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(`expected ok, got: ${result.error}`);
  return result.value;
}

describe("default workspace", () => {
  it("starts with one Python starter file that is open and active", () => {
    const ws = fresh();
    expect(ws.files).toHaveLength(1);
    expect(ws.files[0]).toMatchObject({ base: "main", language: "python", content: LANGUAGES.python.starter });
    expect(ws.activeId).toBe(ws.files[0].id);
    expect(ws.openIds).toEqual([ws.activeId]);
  });
});

describe("file names", () => {
  it("accepts a bare name or one that already carries the extension", () => {
    expect(cleanBaseName("solution")).toEqual({ ok: true, value: "solution" });
    expect(cleanBaseName("Solution.CPP")).toEqual({ ok: true, value: "Solution" });
  });

  it("rejects empty, unsafe and overlong names", () => {
    expect(cleanBaseName("   ").ok).toBe(false);
    expect(cleanBaseName("../etc").ok).toBe(false);
    expect(cleanBaseName("a b").ok).toBe(false);
    expect(cleanBaseName("1abc").ok).toBe(false);
    expect(cleanBaseName("x".repeat(41)).ok).toBe(false);
  });

  it("refuses a duplicate name, ignoring case", () => {
    const ws = fresh();
    const withCpp = mustOk(addFile(ws, "Main", "cpp", makeId));
    expect(addFile(withCpp, "main", "cpp", makeId)).toEqual({ ok: false, error: "main.cpp already exists." });
  });

  it("renames a file while keeping its language", () => {
    const ws = fresh();
    const renamed = mustOk(renameFile(ws, ws.files[0].id, "sol"));
    expect(renamed.files[0]).toMatchObject({ base: "sol", language: "python" });
  });
});

describe("files and tabs", () => {
  it("adds a file of the chosen language and makes it active and open", () => {
    const ws = mustOk(addFile(fresh(), "brute", "java", makeId));
    const added = ws.files[ws.files.length - 1];
    expect(added).toMatchObject({ base: "brute", language: "java", content: LANGUAGES.java.starter });
    expect(ws.activeId).toBe(added.id);
    expect(ws.openIds).toContain(added.id);
  });

  it("stops at the file limit", () => {
    let ws = fresh();
    for (let i = 1; ws.files.length < MAX_FILES; i++) ws = mustOk(addFile(ws, `f${i}`, "python", makeId));
    expect(addFile(ws, "one-more", "python", makeId)).toEqual({ ok: false, error: `A workspace can hold at most ${MAX_FILES} files.` });
  });

  it("never deletes the last file", () => {
    const ws = fresh();
    expect(removeFile(ws, ws.files[0].id)).toEqual({ ok: false, error: "A workspace needs at least one file." });
  });

  it("moves the active file to another open tab when the active one is deleted", () => {
    const first = fresh();
    const withSecond = mustOk(addFile(first, "second", "cpp", makeId));
    const secondId = withSecond.activeId;
    const after = mustOk(removeFile(withSecond, secondId));
    expect(after.files.map((f) => f.id)).not.toContain(secondId);
    expect(after.openIds).not.toContain(secondId);
    expect(after.openIds).toContain(after.activeId);
  });

  it("keeps the last open tab open", () => {
    const ws = fresh();
    expect(closeTab(ws, ws.activeId)).toBe(ws);
  });

  it("closes a tab and falls back to the previous open one", () => {
    const base = fresh();
    const two = mustOk(addFile(base, "b", "cpp", makeId));
    const closed = closeTab(two, two.activeId);
    expect(closed.openIds).toEqual([base.files[0].id]);
    expect(closed.activeId).toBe(base.files[0].id);
  });

  it("reopens a file from the explorer", () => {
    const base = fresh();
    const two = mustOk(addFile(base, "b", "cpp", makeId));
    const closed = closeTab(two, two.activeId);
    const reopened = openFile(closed, two.activeId);
    expect(reopened.openIds).toContain(two.activeId);
    expect(reopened.activeId).toBe(two.activeId);
  });
});

describe("switching language", () => {
  it("swaps an untouched starter for the new language's starter and changes the extension", () => {
    const ws = fresh();
    const result = mustOk(changeLanguage(ws, ws.files[0].id, "cpp"));
    expect(result.starterReplaced).toBe(true);
    expect(result.workspace.files[0]).toMatchObject({ language: "cpp", content: LANGUAGES.cpp.starter });
  });

  it("keeps code the user wrote and only changes the language and extension", () => {
    const ws = changeContent(fresh(), fresh().files[0].id, "print('mine')");
    const id = ws.files[0].id;
    const result = mustOk(changeLanguage(ws, id, "java"));
    expect(result.starterReplaced).toBe(false);
    expect(result.workspace.files[0]).toMatchObject({ language: "java", content: "print('mine')" });
  });

  it("names a Java file Main when its base name is not a valid class name", () => {
    const ws = mustOk(addFile(fresh(), "my-sol", "python", makeId));
    const result = mustOk(changeLanguage(ws, ws.activeId, "java"));
    expect(result.workspace.files.find((f) => f.id === ws.activeId)?.base).toBe("Main");
  });

  it("refuses a switch that would collide with another file name", () => {
    const base = fresh();
    const withMain = mustOk(addFile(base, "main", "cpp", makeId));
    // main.py -> main.cpp would collide with the existing main.cpp
    expect(changeLanguage(withMain, base.files[0].id, "cpp")).toEqual({ ok: false, error: "main.cpp already exists. Rename the file first." });
    // and main.cpp -> main.py would collide with the existing main.py
    expect(changeLanguage(withMain, withMain.files[1].id, "python").ok).toBe(false);
  });

  it("treats an empty buffer as untouched", () => {
    expect(isUntouchedStarter({ id: "x", base: "a", language: "cpp", content: "  \n" })).toBe(true);
  });
});

describe("reset, panels and parsing", () => {
  it("resets a file to its starter", () => {
    const ws = changeContent(fresh(), fresh().files[0].id, "junk");
    expect(resetFile(ws, ws.files[0].id).files[0].content).toBe(LANGUAGES.python.starter);
  });

  it("clamps the output panel height", () => {
    const ws = fresh();
    expect(setPanelHeight(ws, 10).panelHeight).toBe(PANEL_MIN_HEIGHT);
    expect(setPanelHeight(ws, 99999).panelHeight).toBe(PANEL_MAX_HEIGHT);
  });

  it("round-trips a valid workspace", () => {
    const ws = fresh();
    expect(parseWorkspace(JSON.parse(JSON.stringify(ws)))).toEqual(ws);
  });

  it("rejects data that is not a workspace", () => {
    expect(parseWorkspace(null)).toBeNull();
    expect(parseWorkspace({ version: 2 })).toBeNull();
    expect(parseWorkspace({ ...fresh(), files: [{ id: "a", base: "x", language: "rust", content: "" }] })).toBeNull();
  });

  it("rejects duplicate file ids rather than guessing which file is meant", () => {
    const ws = fresh();
    const duplicated = { ...ws, files: [ws.files[0], { ...ws.files[0], base: "other" }] };
    expect(parseWorkspace(duplicated)).toBeNull();
  });

  it("rejects a file whose content exceeds the stored limit", () => {
    const ws = fresh();
    expect(parseWorkspace({ ...ws, files: [{ ...ws.files[0], content: "x".repeat(MAX_STORED_FILE_CHARS + 1) }] })).toBeNull();
  });

  it("falls back to defaults for damaged preferences and layout, keeping the code", () => {
    const ws = fresh();
    const parsed = parseWorkspace({ ...ws, prefs: { fontSize: 99 }, panelHeight: "tall", explorerOpen: "yes" });
    expect(parsed).not.toBeNull();
    expect(parsed?.prefs).toEqual({ fontSize: 14, tabSize: 4, wordWrap: false });
    expect(parsed?.panelHeight).toBe(240);
    expect(parsed?.explorerOpen).toBe(true);
    expect(parsed?.files[0].content).toBe(ws.files[0].content);
  });

  it("repairs an active file that no longer exists", () => {
    const ws = fresh();
    expect(parseWorkspace({ ...ws, activeId: "gone", openIds: ["gone"] })?.activeId).toBe(ws.files[0].id);
  });
});
