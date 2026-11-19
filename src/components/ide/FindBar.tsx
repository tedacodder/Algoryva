"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { Icon } from "@/components/Icon";

type Props = {
  query: string;
  replacement: string;
  showReplace: boolean;
  matchCount: number;
  onQuery: (value: string) => void;
  onReplacement: (value: string) => void;
  onNext: () => void;
  onReplaceOne: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
  focusReplace: boolean;
  /** Changes each time the bar is asked for, so an already-open bar takes focus again. */
  focusKey: number;
};

/** Find, and optionally replace, for the open file. Case-sensitive. Enter finds the next match; Escape closes. */
export function FindBar({ query, replacement, showReplace, matchCount, onQuery, onReplacement, onNext, onReplaceOne, onReplaceAll, onClose, focusReplace, focusKey }: Props) {
  const findRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (focusReplace ? replaceRef : findRef).current?.focus();
  }, [focusReplace, showReplace, focusKey]);

  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (event.key === "Enter") {
      event.preventDefault();
      onNext();
    }
  };

  const countText = !query ? "" : matchCount === 0 ? "No matches" : `${matchCount} ${matchCount === 1 ? "match" : "matches"}`;

  return (
    <div role="search" aria-label="Find and replace" className="flex flex-col gap-2 border-b border-line bg-surface px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={findRef}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          onKeyDown={onKey}
          placeholder="Find"
          aria-label="Find"
          className="input h-8 w-56 max-w-full text-[13px]"
        />
        <span className="min-w-20 text-xs text-muted" aria-live="polite">{countText}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onNext} disabled={!query}>Next</button>
        <button type="button" className="btn btn-quiet btn-sm btn-icon" onClick={onClose} aria-label="Close find">
          <Icon name="x" size={16} />
        </button>
      </div>
      {showReplace && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={replaceRef}
            value={replacement}
            onChange={(event) => onReplacement(event.target.value)}
            onKeyDown={onKey}
            placeholder="Replace with"
            aria-label="Replace with"
            className="input h-8 w-56 max-w-full text-[13px]"
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={onReplaceOne} disabled={!query}>Replace</button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onReplaceAll} disabled={!query || matchCount === 0}>Replace all</button>
        </div>
      )}
    </div>
  );
}
