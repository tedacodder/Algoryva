import type { SaveState } from "./useWorkspace";
import type { CursorInfo } from "./CodeEditor";

type Props = {
  saveState: SaveState;
  cursor: CursorInfo;
  languageLabel: string;
  fileBytes: number;
  workspaceKib: number;
  runningLabel: string | null;
};

const SAVE_TEXT: Record<SaveState, string> = {
  loading: "Loading…",
  saving: "Saving…",
  saved: "Saved in this browser",
  error: "Not saved",
};

/** Cursor position, save state and sizes. Everything shown here is measured, not assumed. */
export function StatusBar({ saveState, cursor, languageLabel, fileBytes, workspaceKib, runningLabel }: Props) {
  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-3 overflow-x-auto border-t border-line bg-surface px-3 font-mono text-[11px] text-muted">
      <div className="flex items-center gap-3 whitespace-nowrap">
        <span className={saveState === "error" ? "text-bad" : undefined} role="status">{SAVE_TEXT[saveState]}</span>
        {runningLabel && <span className="text-brand">{runningLabel}</span>}
      </div>
      <div className="flex items-center gap-3 whitespace-nowrap">
        <span>Ln {cursor.line}, Col {cursor.column}</span>
        <span>{(fileBytes / 1024).toFixed(1)} KiB</span>
        <span>Workspace {workspaceKib} KiB</span>
        <span className="text-soft">{languageLabel}</span>
      </div>
    </footer>
  );
}
