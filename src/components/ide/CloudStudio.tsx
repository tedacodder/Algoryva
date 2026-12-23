"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { BottomPanel, type PanelTab } from "./BottomPanel";
import { CodeEditor, type CursorInfo, type EditorHandle } from "./CodeEditor";
import { EditorTabs } from "./EditorTabs";
import { FileExplorer } from "./FileExplorer";
import { FindBar } from "./FindBar";
import { IdeToolbar } from "./IdeToolbar";
import { StatusBar } from "./StatusBar";
import { useRun } from "./useRun";
import { useWorkspace, type Notice } from "./useWorkspace";
import { findMatches, insertText, nextMatch, replaceEverywhere, replaceSelection } from "@/lib/ide/editing";
import { LANGUAGES, type LanguageId } from "@/lib/ide/languages";
import { runRequestSchema } from "@/lib/ide/run-contract";
import {
  addFile,
  changeContent,
  changeLanguage,
  closeTab,
  findFile,
  fileName,
  openFile,
  removeFile,
  renameFile,
  resetFile,
  setPanelHeight,
  setPrefs,
  setStdin,
  toggleExplorer,
  workspaceBytes,
  type EditorPrefs,
  type IdeFile,
} from "@/lib/ide/workspace";

type FindState = { open: boolean; replace: boolean; query: string; replacement: string; focusKey: number };
const NO_FIND: FindState = { open: false, replace: false, query: "", replacement: "", focusKey: 0 };
const ARROW_STEP = 24;

function runningLabel(view: ReturnType<typeof useRun>["view"]): string | null {
  return view.phase === "running" ? "Running…" : null;
}

/**
 * The whole Cloud Studio: a single-file-first workspace with tabs, find and replace, a bottom panel, and autosave.
 * Each concern lives in its own module; this component only connects them.
 */
export function CloudStudio() {
  const { workspace: ws, setWorkspace, ready, notice, setNotice, saveState, saveNow } = useWorkspace();
  const run = useRun();
  const editor = useRef<EditorHandle | null>(null);
  const [panelTab, setPanelTab] = useState<PanelTab>("output");
  const [cursor, setCursor] = useState<CursorInfo>({ line: 1, column: 1 });
  const [find, setFind] = useState<FindState>(NO_FIND);

  const active: IdeFile = findFile(ws, ws.activeId) ?? ws.files[0];
  const language = LANGUAGES[active.language];
  const matches = useMemo(() => findMatches(active.content, find.query), [active.content, find.query]);
  const bytes = useMemo(() => workspaceBytes(ws), [ws]);

  const say = useCallback((tone: Notice["tone"], text: string) => setNotice({ tone, text }), [setNotice]);

  const onContent = useCallback((value: string) => setWorkspace((w) => changeContent(w, active.id, value)), [setWorkspace, active.id]);

  const startRun = useCallback(() => {
    if (run.running) return;
    const parsed = runRequestSchema.safeParse({ language: active.language, code: active.content, stdin: ws.stdin });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const subject = issue?.path[0] === "stdin" ? "The input" : "The source code";
      say("warn", issue?.path[0] === "language" ? "Choose a supported language first." : `${subject} ${issue?.message ?? "is invalid"}.`);
      return;
    }
    setPanelTab("output");
    void run.start(parsed.data);
  }, [run, active.language, active.content, ws.stdin, say]);

  const openFind = useCallback((replace: boolean) => {
    setFind((f) => ({ ...f, open: true, replace: replace || f.replace, focusKey: f.focusKey + 1 }));
  }, []);

  const closeFind = () => {
    setFind((f) => ({ ...f, open: false }));
    editor.current?.focus();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "enter") {
        event.preventDefault();
        startRun();
      } else if (key === "s") {
        event.preventDefault();
        saveNow();
        say("info", "Saved in this browser.");
      } else if (key === "f") {
        event.preventDefault();
        openFind(false);
      } else if (key === "h") {
        event.preventDefault();
        openFind(true);
      } else if (key === "b") {
        event.preventDefault();
        setWorkspace(toggleExplorer);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startRun, saveNow, openFind, setWorkspace, say]);

  // ---- find and replace -------------------------------------------------------------------------------------------
  const findNext = () => {
    if (!find.query) return say("info", "Type text to find.");
    const sel = editor.current?.getSelection() ?? { start: 0, end: 0 };
    const hit = nextMatch(active.content, find.query, sel.end);
    if (!hit) return say("info", `No matches for “${find.query}”.`);
    editor.current?.select(hit.start, hit.end, false);
  };

  const replaceOne = () => {
    const sel = editor.current?.getSelection() ?? { start: 0, end: 0 };
    const edit = replaceSelection(active.content, sel.start, sel.end, find.query, find.replacement);
    if (!edit) return findNext();
    editor.current?.commit(edit);
    const hit = nextMatch(edit.value, find.query, edit.end);
    if (hit) editor.current?.select(hit.start, hit.end, false);
  };

  const replaceAll = () => {
    const { value, count } = replaceEverywhere(active.content, find.query, find.replacement);
    if (count === 0) return say("info", `No matches for “${find.query}”.`);
    editor.current?.commit({ value, start: 0, end: 0 });
    say("info", `Replaced ${count} ${count === 1 ? "occurrence" : "occurrences"}.`);
  };

  const insertSnippet = (code: string) => {
    const sel = editor.current?.getSelection() ?? { start: active.content.length, end: active.content.length };
    editor.current?.commit(insertText(active.content, sel.start, sel.end, code));
  };

  // ---- files ------------------------------------------------------------------------------------------------------
  const changeLanguageOf = (next: LanguageId) => {
    const result = changeLanguage(ws, active.id, next);
    if (!result.ok) return say("warn", result.error);
    setWorkspace(result.value.workspace);
    const renamed = fileName(result.value.workspace.files.find((f) => f.id === active.id) ?? active);
    if (result.value.starterReplaced) say("info", `Loaded the ${LANGUAGES[next].label} starter in ${renamed}.`);
    else if (next === "java") say("info", `Your code was kept as ${renamed}. Java programs must declare public class Main.`);
    else say("info", `Your code was kept, now in ${renamed}.`);
  };

  const createFile = (base: string, lang: LanguageId): string | null => {
    const result = addFile(ws, base, lang);
    if (!result.ok) return result.error;
    setWorkspace(result.value);
    return null;
  };

  const renameOne = (id: string, base: string): string | null => {
    const result = renameFile(ws, id, base);
    if (!result.ok) return result.error;
    setWorkspace(result.value);
    return null;
  };

  const deleteOne = (id: string) => {
    const result = removeFile(ws, id);
    if (!result.ok) return say("warn", result.error);
    setWorkspace(result.value);
  };

  const resetActive = () => {
    if (!window.confirm(`Replace ${fileName(active)} with the ${language.label} starter? Your current code will be lost.`)) return;
    setWorkspace((w) => resetFile(w, active.id));
    say("info", "Starter restored.");
  };

  // ---- clipboard and download -------------------------------------------------------------------------------------
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(active.content);
      say("info", "Code copied.");
    } catch {
      say("warn", "Copy failed. Select the code and copy it manually.");
    }
  };

  const copyOutput = async () => {
    if (run.view.phase !== "finished") return;
    const text = [run.view.outcome.stdout, run.view.outcome.stderr].filter(Boolean).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      say("info", "Output copied.");
    } catch {
      say("warn", "Copy failed. Select the output and copy it manually.");
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([active.content], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName(active);
    link.click();
    URL.revokeObjectURL(url);
  };

  // ---- layout -----------------------------------------------------------------------------------------------------
  const beginResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = ws.panelHeight;
    const move = (moveEvent: PointerEvent) => setWorkspace((w) => setPanelHeight(w, startHeight + (startY - moveEvent.clientY)));
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };

  const nudgeResize = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const delta = event.key === "ArrowUp" ? ARROW_STEP : -ARROW_STEP;
    setWorkspace((w) => setPanelHeight(w, w.panelHeight + delta));
  };

  const setPrefsPatch = (patch: Partial<EditorPrefs>) => setWorkspace((w) => setPrefs(w, patch));

  const saveLabel = ready ? saveState : "loading";

  return (
    <section
      aria-label="Cloud Studio"
      className="flex h-[calc(100dvh-11rem)] min-h-[560px] flex-col overflow-hidden rounded-card border border-line bg-bg shadow-e1 lg:h-[calc(100dvh-8rem)]"
    >
      <IdeToolbar
        language={active.language}
        onLanguage={changeLanguageOf}
        running={run.running}
        onRun={startRun}
        onStop={run.cancel}
        onStarter={resetActive}
        onFind={() => openFind(false)}
        onSnippet={insertSnippet}
        onCopy={copyCode}
        onDownload={download}
        prefs={ws.prefs}
        onPrefs={setPrefsPatch}
        explorerOpen={ws.explorerOpen}
        onToggleExplorer={() => setWorkspace(toggleExplorer)}
      />

      {notice && (
        <div role="status" className={`flex items-center justify-between gap-3 border-b px-3 py-1.5 text-xs ${notice.tone === "error" ? "border-bad/30 bg-bad/5 text-bad" : notice.tone === "warn" ? "border-warn/30 bg-warn/5 text-warn" : "border-line bg-sunken text-soft"}`}>
          <span>{notice.text}</span>
          <button type="button" className="text-muted hover:text-fg" onClick={() => setNotice(null)} aria-label="Dismiss message">×</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <aside
            aria-label="File explorer"
            className={`${ws.explorerOpen ? "flex" : "hidden"} max-h-44 w-full shrink-0 flex-col overflow-y-auto border-b border-line bg-surface lg:max-h-none lg:w-56 lg:border-b-0 lg:border-r`}
          >
            <FileExplorer
              files={ws.files}
              activeId={active.id}
              onOpen={(id) => setWorkspace((w) => openFile(w, id))}
              onCreate={createFile}
              onRename={renameOne}
              onDelete={deleteOne}
            />
          </aside>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <EditorTabs
              files={ws.files}
              openIds={ws.openIds}
              activeId={active.id}
              onSelect={(id) => setWorkspace((w) => openFile(w, id))}
              onClose={(id) => setWorkspace((w) => closeTab(w, id))}
            />
            {find.open && (
              <FindBar
                query={find.query}
                replacement={find.replacement}
                showReplace={find.replace}
                matchCount={matches.length}
                onQuery={(query) => setFind((f) => ({ ...f, query }))}
                onReplacement={(replacement) => setFind((f) => ({ ...f, replacement }))}
                onNext={findNext}
                onReplaceOne={replaceOne}
                onReplaceAll={replaceAll}
                onClose={closeFind}
                focusReplace={find.replace}
                focusKey={find.focusKey}
              />
            )}
            {ready ? (
              <CodeEditor
                key={active.id}
                editorRef={editor}
                value={active.content}
                onChange={onContent}
                language={language}
                prefs={ws.prefs}
                label={`Code editor for ${fileName(active)}`}
                onCursor={setCursor}
              />
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-muted" role="status">Loading your workspace…</div>
            )}
          </div>
        </div>

        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize output panel"
          aria-valuenow={ws.panelHeight}
          tabIndex={0}
          onPointerDown={beginResize}
          onKeyDown={nudgeResize}
          className="group flex h-2 shrink-0 cursor-row-resize items-center justify-center bg-surface hover:bg-brand/20 focus-visible:bg-brand/30"
        >
          <span className="h-0.5 w-10 rounded-full bg-line-strong group-hover:bg-brand" />
        </div>

        <div className="flex shrink-0 flex-col" style={{ height: ws.panelHeight }}>
          <BottomPanel
            tab={panelTab}
            onTab={setPanelTab}
            view={run.view}
            stdin={ws.stdin}
            onStdin={(value) => setWorkspace((w) => setStdin(w, value))}
            language={language}
            onCopyOutput={copyOutput}
            onClear={run.reset}
          />
        </div>
      </div>

      <StatusBar
        saveState={saveLabel}
        cursor={cursor}
        languageLabel={`${language.label} · ${language.version}`}
        fileBytes={new TextEncoder().encode(active.content).length}
        workspaceKib={Math.ceil(bytes / 1024)}
        runningLabel={runningLabel(run.view)}
      />
    </section>
  );
}
