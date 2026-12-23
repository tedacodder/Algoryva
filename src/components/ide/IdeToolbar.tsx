"use client";

import { Icon } from "@/components/Icon";
import { LANGUAGE_LIST, LANGUAGES, type LanguageId } from "@/lib/ide/languages";
import type { EditorPrefs } from "@/lib/ide/workspace";

type Props = {
  language: LanguageId;
  onLanguage: (language: LanguageId) => void;
  running: boolean;
  onRun: () => void;
  onStop: () => void;
  onStarter: () => void;
  onFind: () => void;
  onSnippet: (code: string) => void;
  onCopy: () => void;
  onDownload: () => void;
  prefs: EditorPrefs;
  onPrefs: (patch: Partial<EditorPrefs>) => void;
  explorerOpen: boolean;
  onToggleExplorer: () => void;
};

const BUTTON = "btn btn-quiet btn-sm h-8 px-2 text-xs";

/** Language, run, and editing actions. Keyboard shortcuts are listed in the page's help text, not here. */
export function IdeToolbar(props: Props) {
  const { language, onLanguage, running, onRun, onStop, onStarter, onFind, onSnippet, onCopy, onDownload, prefs, onPrefs, explorerOpen, onToggleExplorer } = props;
  const spec = LANGUAGES[language];
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
      <button type="button" onClick={onToggleExplorer} className={`${BUTTON} w-8 px-0`} aria-pressed={explorerOpen} aria-label="Toggle file explorer (Ctrl+B)" title="Toggle file explorer (Ctrl+B)">
        <Icon name="panelLeft" size={16} />
      </button>
      <label className="flex items-center gap-1.5">
        <span className="sr-only">Language</span>
        <select
          value={language}
          onChange={(event) => onLanguage(event.target.value as LanguageId)}
          className="input h-8 w-auto min-w-36 py-0 text-[13px] font-semibold"
          aria-label="Language"
        >
          {LANGUAGE_LIST.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <button type="button" onClick={onStarter} className={BUTTON} title="Replace this file with the starter template">
        <Icon name="refresh" size={14} />Starter
      </button>
      <button type="button" onClick={onFind} className={BUTTON} title="Find and replace (Ctrl+F, Ctrl+H)">
        <Icon name="search" size={14} />Find
      </button>
      <label className="flex items-center gap-1">
        <span className="sr-only">Insert snippet</span>
        <select
          value=""
          onChange={(event) => {
            const snippet = spec.snippets.find((item) => item.label === event.target.value);
            if (snippet) onSnippet(snippet.code);
          }}
          aria-label="Insert snippet"
          className="input h-8 w-auto max-w-44 py-0 text-xs"
        >
          <option value="">Insert snippet…</option>
          {spec.snippets.map((item) => <option key={item.label} value={item.label}>{item.label}</option>)}
        </select>
      </label>
      <button type="button" onClick={onCopy} className={BUTTON} title="Copy code"><Icon name="copy" size={14} />Copy</button>
      <button type="button" onClick={onDownload} className={BUTTON} title="Download this file">Download</button>

      <details className="relative">
        <summary className={`${BUTTON} cursor-pointer list-none`}><Icon name="layers" size={14} />Settings</summary>
        <div className="absolute right-0 top-full z-20 mt-1 flex w-60 flex-col gap-3 rounded-card border border-line bg-surface p-3 text-xs shadow-e2">
          <label className="flex items-center justify-between gap-3">
            <span className="text-soft">Font size</span>
            <select value={prefs.fontSize} onChange={(event) => onPrefs({ fontSize: Number(event.target.value) as EditorPrefs["fontSize"] })} className="input h-8 w-20 py-0 text-xs">
              {[12, 13, 14, 16].map((size) => <option key={size} value={size}>{size}px</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-soft">Indentation</span>
            <select value={prefs.tabSize} onChange={(event) => onPrefs({ tabSize: Number(event.target.value) as EditorPrefs["tabSize"] })} className="input h-8 w-20 py-0 text-xs">
              <option value={2}>2 spaces</option>
              <option value={4}>4 spaces</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-soft">Word wrap</span>
            <input type="checkbox" checked={prefs.wordWrap} onChange={(event) => onPrefs({ wordWrap: event.target.checked })} className="accent-brand h-4 w-4" />
          </label>
        </div>
      </details>

      <div className="ml-auto flex items-center gap-2">
        {running ? (
          <button type="button" onClick={onStop} className="btn btn-danger btn-sm h-9 gap-1.5">
            <Icon name="pause" size={14} />Stop
          </button>
        ) : (
          <button type="button" onClick={onRun} className="btn btn-primary btn-sm h-9 gap-1.5 px-4" aria-keyshortcuts="Control+Enter" title="Run (Ctrl+Enter)">
            <Icon name="play" size={14} />Run
            <span className="kbd hidden border-white/30 bg-white/10 text-brand-fg sm:inline-flex">Ctrl+↵</span>
          </button>
        )}
      </div>
    </div>
  );
}
