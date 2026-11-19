"use client";

import { useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type Ref, type UIEvent } from "react";
import { indentLines, newlineWithIndent, toggleLineComment, typeCharacter, type Edit } from "@/lib/ide/editing";
import { tokenize, type TokenKind } from "@/lib/ide/highlight";
import type { LanguageSpec } from "@/lib/ide/languages";
import type { EditorPrefs } from "@/lib/ide/workspace";

export type CursorInfo = { line: number; column: number };

/** What the page can ask of the editor. Every change goes through commit, so the browser's undo history keeps it. */
export type EditorHandle = {
  focus(): void;
  getSelection(): { start: number; end: number };
  select(start: number, end: number, focus?: boolean): void;
  commit(edit: Edit): void;
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  language: LanguageSpec;
  prefs: EditorPrefs;
  label: string;
  onCursor: (cursor: CursorInfo) => void;
  editorRef?: Ref<EditorHandle>;
};

const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: "",
  keyword: "tok-kw",
  builtin: "tok-bi",
  string: "tok-str",
  number: "tok-num",
  comment: "tok-com",
  meta: "tok-fn",
};

/** The smallest span that differs between two documents, so execCommand can replace just that span. */
function diffRegion(before: string, after: string): { from: number; to: number; text: string } {
  const max = Math.min(before.length, after.length);
  let head = 0;
  while (head < max && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < max - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return { from: head, to: before.length - tail, text: after.slice(head, after.length - tail) };
}

/**
 * A plain textarea with a syntax-coloured overlay behind it. The textarea keeps native selection, IME input, and
 * accessibility; the overlay and gutter scroll with it. Line numbers are hidden while word wrap is on, because wrapped
 * lines no longer map one-to-one onto numbers.
 */
export function CodeEditor({ value, onChange, language, prefs, label, onCursor, editorRef }: Props) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const pending = useRef<{ start: number; end: number } | null>(null);
  const unit = " ".repeat(prefs.tabSize);
  const wrap = prefs.wordWrap;
  const tokens = useMemo(() => tokenize(value, language), [value, language]);
  const lineCount = useMemo(() => value.split("\n").length, [value]);
  const gutterText = useMemo(() => Array.from({ length: lineCount }, (_, i) => i + 1).join("\n"), [lineCount]);

  const metrics: CSSProperties = {
    fontFamily: "var(--font-mono)",
    fontSize: `${prefs.fontSize}px`,
    lineHeight: `${Math.round(prefs.fontSize * 1.65)}px`,
    tabSize: prefs.tabSize,
    padding: "12px 16px",
    margin: 0,
    border: 0,
    letterSpacing: "normal",
    scrollbarGutter: "stable",
    whiteSpace: wrap ? "pre-wrap" : "pre",
    overflowWrap: wrap ? "anywhere" : "normal",
  };

  const syncScrollPositions = useCallback((area: HTMLTextAreaElement) => {
    if (overlayRef.current) {
      overlayRef.current.scrollTop = area.scrollTop;
      overlayRef.current.scrollLeft = area.scrollLeft;
    }
    if (gutterRef.current) gutterRef.current.scrollTop = area.scrollTop;
  }, []);

  const report = useCallback(() => {
    const area = areaRef.current;
    if (!area) return;
    const before = area.value.slice(0, area.selectionStart);
    const lastBreak = before.lastIndexOf("\n");
    onCursor({ line: before.split("\n").length, column: before.length - lastBreak });
  }, [onCursor]);

  // After the document changes, put the selection where the last edit left it.
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (area && pending.current) {
      area.setSelectionRange(pending.current.start, pending.current.end);
      pending.current = null;
    }
    report();
  }, [value, report]);

  const commit = useCallback(
    (edit: Edit) => {
      const area = areaRef.current;
      if (!area) return;
      pending.current = { start: edit.start, end: edit.end };
      if (edit.value === area.value) {
        area.setSelectionRange(edit.start, edit.end);
        pending.current = null;
        return;
      }
      const region = diffRegion(area.value, edit.value);
      area.focus();
      area.setSelectionRange(region.from, region.to);
      let inserted = false;
      try {
        inserted = document.execCommand("insertText", false, region.text);
      } catch {
        inserted = false;
      }
      if (!inserted) onChange(edit.value);
      area.setSelectionRange(edit.start, edit.end);
    },
    [onChange],
  );

  useImperativeHandle(
    editorRef,
    () => ({
      focus: () => areaRef.current?.focus(),
      getSelection: () => ({ start: areaRef.current?.selectionStart ?? 0, end: areaRef.current?.selectionEnd ?? 0 }),
      select: (start, end, focus = true) => {
        const area = areaRef.current;
        if (!area) return;
        if (focus) area.focus();
        area.setSelectionRange(start, end);
        if (!wrap) {
          // Without focus, browsers may not scroll the selection into view, so scroll to its line here.
          const line = area.value.slice(0, start).split("\n").length - 1;
          area.scrollTop = Math.max(0, line * Math.round(prefs.fontSize * 1.65) - area.clientHeight / 2);
          syncScrollPositions(area);
        }
        report();
      },
      commit,
    }),
    [commit, report, syncScrollPositions, wrap, prefs.fontSize],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const area = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = area;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && event.key === "/") {
      event.preventDefault();
      commit(toggleLineComment(value, start, end, language.commentPrefix));
      return;
    }
    if (mod || event.altKey) {
      // Ctrl/Cmd+Enter runs the code. The page handles it; here we only stop the newline it would otherwise insert.
      if (event.key === "Enter") event.preventDefault();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      commit(indentLines(value, start, end, unit, event.shiftKey));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      commit(newlineWithIndent(value, start, end, language, unit));
      return;
    }
    if (event.key.length === 1) {
      const edit = typeCharacter(value, start, end, event.key);
      if (edit) {
        event.preventDefault();
        commit(edit);
      }
    }
  };

  const syncScroll = (event: UIEvent<HTMLTextAreaElement>) => syncScrollPositions(event.currentTarget);

  return (
    <div className="relative flex min-h-0 flex-1 bg-sunken">
      {!wrap && (
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-12 shrink-0 select-none overflow-hidden border-r border-line bg-surface text-right text-muted/70"
          style={{ ...metrics, padding: "12px 10px 12px 0", overflowY: "hidden" }}
        >
          <pre style={{ margin: 0, font: "inherit", whiteSpace: "pre" }}>{gutterText}</pre>
        </div>
      )}
      <div className="relative min-w-0 flex-1 overflow-hidden">
        <pre
          ref={overlayRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden text-fg"
          style={metrics}
        >
          {tokens.map((token, index) => (
            <span key={index} className={TOKEN_CLASS[token.kind] || undefined}>
              {token.text}
            </span>
          ))}
          {" "}
        </pre>
        <textarea
          ref={areaRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onScroll={syncScroll}
          onSelect={report}
          onClick={report}
          onKeyUp={report}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          wrap={wrap ? "soft" : "off"}
          aria-label={label}
          className="absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent outline-none"
          style={{ ...metrics, color: "transparent", caretColor: "rgb(var(--fg))" }}
        />
      </div>
    </div>
  );
}
