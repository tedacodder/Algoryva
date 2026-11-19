"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { loadWorkspace, saveWorkspace, type KeyValueStore, type SaveResult } from "@/lib/ide/storage";
import { createDefaultWorkspace, type IdeWorkspace } from "@/lib/ide/workspace";

export type Notice = { tone: "info" | "warn" | "error"; text: string };
export type SaveState = "loading" | "saving" | "saved" | "error";

const SAVE_DELAY_MS = 400;

function browserStore(): KeyValueStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function saveFailureText(result: Extract<SaveResult, { ok: false }>): string {
  return result.reason === "quota"
    ? "Browser storage is full. Remove a file or shorten the code. Recent changes are not saved yet."
    : "Changes could not be saved in this browser.";
}

/** The workspace, loaded after mount (so server and client markup match) and autosaved to this browser. */
export function useWorkspace() {
  const [workspace, setWorkspace] = useState<IdeWorkspace>(() => createDefaultWorkspace());
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("loading");
  const latest = useRef(workspace);
  const loaded = useRef(false);

  useEffect(() => {
    latest.current = workspace;
  }, [workspace]);

  useEffect(() => {
    const store = browserStore();
    if (!store) {
      setNotice({ tone: "warn", text: "This browser blocks local storage, so your code will be lost on refresh." });
      setSaveState("error");
    } else {
      const result = loadWorkspace(store);
      if (result.status === "loaded") setWorkspace(result.workspace);
      if (result.status === "recovered") {
        setNotice({
          tone: "warn",
          text: result.backedUp
            ? "Your saved workspace could not be read. A copy was kept, and a new workspace was started."
            : "Your saved workspace could not be read, and a new workspace was started.",
        });
      }
      if (result.status === "unavailable") {
        setNotice({ tone: "warn", text: "Browser storage is unavailable, so your code will be lost on refresh." });
        setSaveState("error");
      } else {
        setSaveState("saved");
      }
    }
    loaded.current = true;
    setReady(true);
  }, []);

  // Autosave, debounced. Gated on `ready` so the default workspace never overwrites what is stored.
  useEffect(() => {
    if (!ready) return;
    const store = browserStore();
    if (!store) return;
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      const result = saveWorkspace(store, workspace);
      setSaveState(result.ok ? "saved" : "error");
      if (!result.ok) setNotice({ tone: "error", text: saveFailureText(result) });
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [workspace, ready]);

  // Last chance to persist when the tab is closed or refreshed, without waiting for the debounce.
  useEffect(() => {
    const flush = () => {
      const store = browserStore();
      if (store && loaded.current) saveWorkspace(store, latest.current);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  const saveNow = useCallback(() => {
    const store = browserStore();
    if (!store || !loaded.current) return;
    const result = saveWorkspace(store, latest.current);
    setSaveState(result.ok ? "saved" : "error");
    if (!result.ok) setNotice({ tone: "error", text: saveFailureText(result) });
  }, []);

  return { workspace, setWorkspace, ready, notice, setNotice, saveState, saveNow };
}
