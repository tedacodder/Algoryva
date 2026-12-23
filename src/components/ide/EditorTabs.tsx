"use client";

import { Icon } from "@/components/Icon";
import { fileName, type IdeFile } from "@/lib/ide/workspace";

type Props = {
  files: IdeFile[];
  openIds: string[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
};

/** Open files as tabs. The last open tab has no close button; a file is removed from the explorer instead. */
export function EditorTabs({ files, openIds, activeId, onSelect, onClose }: Props) {
  const open = openIds.map((id) => files.find((f) => f.id === id)).filter((f): f is IdeFile => Boolean(f));
  return (
    <div role="tablist" aria-label="Open files" className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-line bg-surface">
      {open.map((file) => {
        const active = file.id === activeId;
        return (
          <div
            key={file.id}
            className={`group flex shrink-0 items-center border-r border-line font-mono text-xs ${active ? "border-t-2 border-t-brand bg-bg text-fg" : "text-muted hover:text-fg"}`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(file.id)}
              className="h-full px-3 pt-px"
            >
              {fileName(file)}
            </button>
            {open.length > 1 && (
              <button type="button" onClick={() => onClose(file.id)} aria-label={`Close ${fileName(file)}`} className="mr-1.5 rounded p-0.5 text-muted opacity-60 hover:text-fg hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100">
                <Icon name="x" size={12} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
