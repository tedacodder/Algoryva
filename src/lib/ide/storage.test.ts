import { describe, expect, it } from "vitest";
import { BACKUP_KEY, STORAGE_KEY, loadWorkspace, saveWorkspace, type KeyValueStore } from "./storage";
import { createDefaultWorkspace, type IdeWorkspace } from "./workspace";

function memoryStore(initial: Record<string, string> = {}, options: { quotaAfter?: number; broken?: boolean } = {}): KeyValueStore & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem(key) {
      if (options.broken) throw new Error("storage disabled");
      return key in data ? data[key] : null;
    },
    setItem(key, value) {
      if (options.broken) throw new Error("storage disabled");
      if (options.quotaAfter !== undefined && value.length > options.quotaAfter) {
        const error = new Error("full");
        error.name = "QuotaExceededError";
        throw error;
      }
      data[key] = value;
    },
  };
}

const sample = (): IdeWorkspace => createDefaultWorkspace(() => "abc");

describe("loading", () => {
  it("reports an empty store", () => {
    expect(loadWorkspace(memoryStore())).toEqual({ status: "empty" });
  });

  it("restores exactly what was saved", () => {
    const ws = sample();
    const store = memoryStore();
    saveWorkspace(store, ws);
    expect(loadWorkspace(store)).toEqual({ status: "loaded", workspace: ws });
  });

  it("keeps unreadable data as a backup and starts fresh, so nothing is silently lost", () => {
    const store = memoryStore({ [STORAGE_KEY]: "{not json" });
    expect(loadWorkspace(store)).toEqual({ status: "recovered", backedUp: true });
    expect(store.data[BACKUP_KEY]).toBe("{not json");
  });

  it("reports recovery even when the backup itself cannot be written", () => {
    const store = memoryStore({ [STORAGE_KEY]: JSON.stringify({ version: 9 }) });
    const broken = { ...store, setItem: () => { throw new Error("full"); } };
    expect(loadWorkspace(broken)).toEqual({ status: "recovered", backedUp: false });
  });

  it("reports when storage cannot be read at all", () => {
    expect(loadWorkspace(memoryStore({}, { broken: true }))).toEqual({ status: "unavailable" });
  });
});

describe("saving", () => {
  it("reports a full store separately from other failures", () => {
    const ws = sample();
    expect(saveWorkspace(memoryStore({}, { quotaAfter: 10 }), ws)).toEqual({ ok: false, reason: "quota" });
    expect(saveWorkspace(memoryStore({}, { broken: true }), ws)).toEqual({ ok: false, reason: "unavailable" });
  });
});
