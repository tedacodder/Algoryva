import { parseWorkspace, serializeWorkspace, type IdeWorkspace } from "./workspace";

export const STORAGE_KEY = "algoryva.cloud-studio.v1";
/** An unreadable saved workspace is copied here before a fresh one starts, so nothing is silently discarded. */
export const BACKUP_KEY = `${STORAGE_KEY}.backup`;

export type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type LoadResult =
  | { status: "loaded"; workspace: IdeWorkspace }
  | { status: "empty" }
  | { status: "recovered"; backedUp: boolean }
  | { status: "unavailable" };

export type SaveResult = { ok: true } | { ok: false; reason: "quota" | "unavailable" };

export function loadWorkspace(store: KeyValueStore): LoadResult {
  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return { status: "unavailable" };
  }
  if (raw === null) return { status: "empty" };
  let parsed: unknown = undefined;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  const workspace = parseWorkspace(parsed);
  if (workspace) return { status: "loaded", workspace };
  let backedUp = false;
  try {
    store.setItem(BACKUP_KEY, raw);
    backedUp = true;
  } catch {
    backedUp = false;
  }
  return { status: "recovered", backedUp };
}

export function saveWorkspace(store: KeyValueStore, workspace: IdeWorkspace): SaveResult {
  try {
    store.setItem(STORAGE_KEY, serializeWorkspace(workspace));
    return { ok: true };
  } catch (error) {
    const quota = error instanceof Error && error.name === "QuotaExceededError";
    return { ok: false, reason: quota ? "quota" : "unavailable" };
  }
}
