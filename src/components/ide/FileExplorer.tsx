"use client";

import { useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { LANGUAGE_IDS, LANGUAGES, type LanguageId } from "@/lib/ide/languages";
import { MAX_FILES } from "@/lib/ide/limits";
import { fileName, type IdeFile } from "@/lib/ide/workspace";

type Props = {
  files: IdeFile[];
  activeId: string;
  onOpen: (id: string) => void;
  onCreate: (base: string, language: LanguageId) => string | null;
  onRename: (id: string, base: string) => string | null;
  onDelete: (id: string) => void;
};

function NameField({ label, initial, language, onLanguage, onSubmit, onCancel, showLanguage }: {
  label: string;
  initial: string;
  language: LanguageId;
  onLanguage: (value: LanguageId) => void;
  onSubmit: (value: string) => void;
  onCancel: () => void;
  showLanguage: boolean;
}) {
  const [value, setValue] = useState(initial);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(value);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5 rounded-ctl border border-line bg-surface p-2">
      <input
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Escape") onCancel(); }}
        aria-label={label}
        placeholder="file name"
        maxLength={60}
        className="input h-8 text-[13px]"
      />
      {showLanguage && (
        <select aria-label="Language" value={language} onChange={(event) => onLanguage(event.target.value as LanguageId)} className="input h-8 text-[13px]">
          {LANGUAGE_IDS.map((id) => <option key={id} value={id}>{LANGUAGES[id].label}</option>)}
        </select>
      )}
      <div className="flex gap-1.5">
        <button type="submit" className="btn btn-primary btn-sm flex-1">Save</button>
        <button type="button" className="btn btn-secondary btn-sm flex-1" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/** Files in the workspace. A flat list: the workspace is single-file first, with folders reserved for later. */
export function FileExplorer({ files, activeId, onOpen, onCreate, onRename, onDelete }: Props) {
  const [creating, setCreating] = useState(false);
  const [newLanguage, setNewLanguage] = useState<LanguageId>("python");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finishCreate = (base: string) => {
    const problem = onCreate(base, newLanguage);
    setError(problem);
    if (!problem) setCreating(false);
  };

  const finishRename = (id: string, base: string) => {
    const problem = onRename(id, base);
    setError(problem);
    if (!problem) setRenamingId(null);
  };

  return (
    <div className="flex min-h-0 flex-col gap-2 p-2">
      <div className="flex items-center justify-between px-1">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
          Files {files.length}/{MAX_FILES}
        </span>
        <button
          type="button"
          onClick={() => { setCreating((open) => !open); setError(null); }}
          disabled={files.length >= MAX_FILES}
          className="btn btn-quiet btn-sm h-7 px-2 text-xs"
          aria-expanded={creating}
        >
          <Icon name="plus" size={14} />New file
        </button>
      </div>

      {creating && (
        <NameField
          label="New file name"
          initial="solution"
          language={newLanguage}
          onLanguage={setNewLanguage}
          onSubmit={finishCreate}
          onCancel={() => { setCreating(false); setError(null); }}
          showLanguage
        />
      )}

      <ul className="flex flex-col gap-0.5" aria-label="Workspace files">
        {files.map((file) => {
          const active = file.id === activeId;
          if (renamingId === file.id) {
            return (
              <li key={file.id}>
                <NameField
                  label={`Rename ${fileName(file)}`}
                  initial={file.base}
                  language={file.language}
                  onLanguage={() => undefined}
                  onSubmit={(base) => finishRename(file.id, base)}
                  onCancel={() => { setRenamingId(null); setError(null); }}
                  showLanguage={false}
                />
              </li>
            );
          }
          return (
            <li key={file.id} className="group flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpen(file.id)}
                aria-current={active ? "true" : undefined}
                className={`flex min-w-0 flex-1 items-center gap-2 rounded-ctl px-2 py-1.5 text-left font-mono text-[13px] transition-colors ${active ? "bg-brand/10 text-brand" : "text-soft hover:bg-sunken hover:text-fg"}`}
              >
                <Icon name="note" size={15} className="shrink-0" />
                <span className="truncate">{fileName(file)}</span>
                <span className="ml-auto shrink-0 text-[10px] uppercase text-muted">{LANGUAGES[file.language].extension}</span>
              </button>
              <button type="button" onClick={() => { setRenamingId(file.id); setError(null); }} className="btn btn-quiet btn-sm btn-icon h-7 w-7 opacity-60 hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100" aria-label={`Rename ${fileName(file)}`}>
                <Icon name="pencil" size={13} />
              </button>
              <button
                type="button"
                disabled={files.length <= 1}
                onClick={() => { if (window.confirm(`Delete ${fileName(file)}? This cannot be undone.`)) onDelete(file.id); }}
                className="btn btn-quiet btn-sm btn-icon h-7 w-7 opacity-60 hover:text-bad hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100"
                aria-label={`Delete ${fileName(file)}`}
              >
                <Icon name="trash" size={13} />
              </button>
            </li>
          );
        })}
      </ul>

      {error && <p role="alert" className="px-1 text-xs text-bad">{error}</p>}
    </div>
  );
}
