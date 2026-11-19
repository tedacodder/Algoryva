import { z } from "zod";
import { LANGUAGES, LANGUAGE_IDS, fileNameFor, type LanguageId } from "./languages";
import { MAX_FILES, MAX_NAME_LENGTH, MAX_STDIN_BYTES, MAX_STORED_FILE_CHARS, utf8Bytes } from "./limits";

export type EditorPrefs = { fontSize: 12 | 13 | 14 | 16; tabSize: 2 | 4; wordWrap: boolean };
export type IdeFile = { id: string; base: string; language: LanguageId; content: string };
export type IdeWorkspace = {
  version: 1;
  files: IdeFile[];
  activeId: string;
  openIds: string[];
  stdin: string;
  prefs: EditorPrefs;
  panelHeight: number;
  explorerOpen: boolean;
};
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export const DEFAULT_PREFS: EditorPrefs = { fontSize: 14, tabSize: 4, wordWrap: false };
export const DEFAULT_PANEL_HEIGHT = 240;
export const PANEL_MIN_HEIGHT = 120;
export const PANEL_MAX_HEIGHT = 900;

const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]*$/;

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function fileName(file: Pick<IdeFile, "base" | "language">): string {
  return fileNameFor(file.base, file.language);
}

/** Accepts a name with or without a known extension, and returns the bare base name. */
export function cleanBaseName(raw: string): Result<string> {
  let base = raw.trim();
  for (const spec of Object.values(LANGUAGES)) {
    const suffix = `.${spec.extension}`;
    if (base.toLowerCase().endsWith(suffix)) {
      base = base.slice(0, -suffix.length);
      break;
    }
  }
  if (!base) return { ok: false, error: "Enter a file name." };
  if (base.length > MAX_NAME_LENGTH) return { ok: false, error: `Use ${MAX_NAME_LENGTH} characters or fewer.` };
  if (!NAME_PATTERN.test(base)) {
    return { ok: false, error: "Use letters, digits, _ or -, starting with a letter or _." };
  }
  return { ok: true, value: base };
}

export function starterFile(id: string, language: LanguageId, base = "main"): IdeFile {
  return { id, base, language, content: LANGUAGES[language].starter };
}

export function createDefaultWorkspace(makeId: () => string = newId): IdeWorkspace {
  const file = starterFile(makeId(), "python", "main");
  return {
    version: 1,
    files: [file],
    activeId: file.id,
    openIds: [file.id],
    stdin: "",
    prefs: DEFAULT_PREFS,
    panelHeight: DEFAULT_PANEL_HEIGHT,
    explorerOpen: true,
  };
}

/** True when the buffer is empty or still exactly the starter it was created with, so switching language may replace it. */
export function isUntouchedStarter(file: IdeFile): boolean {
  const normalise = (text: string) => text.replace(/\r\n/g, "\n").trimEnd();
  return normalise(file.content) === "" || normalise(file.content) === normalise(LANGUAGES[file.language].starter);
}

export function findFile(ws: IdeWorkspace, id: string): IdeFile | undefined {
  return ws.files.find((f) => f.id === id);
}

function nameTaken(ws: IdeWorkspace, name: string, exceptId?: string): boolean {
  const wanted = name.toLowerCase();
  return ws.files.some((f) => f.id !== exceptId && fileName(f).toLowerCase() === wanted);
}

function patchFile(ws: IdeWorkspace, id: string, patch: Partial<IdeFile>): IdeWorkspace {
  return { ...ws, files: ws.files.map((f) => (f.id === id ? { ...f, ...patch } : f)) };
}

export function addFile(ws: IdeWorkspace, rawBase: string, language: LanguageId, makeId: () => string = newId): Result<IdeWorkspace> {
  if (ws.files.length >= MAX_FILES) return { ok: false, error: `A workspace can hold at most ${MAX_FILES} files.` };
  const cleaned = cleanBaseName(rawBase);
  if (!cleaned.ok) return cleaned;
  const file = starterFile(makeId(), language, cleaned.value);
  if (nameTaken(ws, fileName(file))) return { ok: false, error: `${fileName(file)} already exists.` };
  return {
    ok: true,
    value: { ...ws, files: [...ws.files, file], activeId: file.id, openIds: [...ws.openIds, file.id] },
  };
}

export function renameFile(ws: IdeWorkspace, id: string, rawBase: string): Result<IdeWorkspace> {
  const file = findFile(ws, id);
  if (!file) return { ok: false, error: "That file no longer exists." };
  const cleaned = cleanBaseName(rawBase);
  if (!cleaned.ok) return cleaned;
  const candidate = fileName({ base: cleaned.value, language: file.language });
  if (nameTaken(ws, candidate, id)) return { ok: false, error: `${candidate} already exists.` };
  return { ok: true, value: patchFile(ws, id, { base: cleaned.value }) };
}

export function removeFile(ws: IdeWorkspace, id: string): Result<IdeWorkspace> {
  if (ws.files.length <= 1) return { ok: false, error: "A workspace needs at least one file." };
  const remaining = ws.files.filter((f) => f.id !== id);
  const openIds = ws.openIds.filter((openId) => openId !== id);
  const fallback = remaining[0].id;
  const nextOpen = openIds.length > 0 ? openIds : [fallback];
  const activeId = ws.activeId === id ? nextOpen[nextOpen.length - 1] : ws.activeId;
  return { ok: true, value: { ...ws, files: remaining, openIds: nextOpen, activeId } };
}

export function openFile(ws: IdeWorkspace, id: string): IdeWorkspace {
  if (!findFile(ws, id)) return ws;
  const openIds = ws.openIds.includes(id) ? ws.openIds : [...ws.openIds, id];
  return { ...ws, openIds, activeId: id };
}

/** The last open tab cannot be closed; the explorer is the way to get rid of a file. */
export function closeTab(ws: IdeWorkspace, id: string): IdeWorkspace {
  if (ws.openIds.length <= 1 || !ws.openIds.includes(id)) return ws;
  const openIds = ws.openIds.filter((openId) => openId !== id);
  const activeId = ws.activeId === id ? openIds[openIds.length - 1] : ws.activeId;
  return { ...ws, openIds, activeId };
}

export function changeContent(ws: IdeWorkspace, id: string, content: string): IdeWorkspace {
  return patchFile(ws, id, { content });
}

export function resetFile(ws: IdeWorkspace, id: string): IdeWorkspace {
  const file = findFile(ws, id);
  return file ? patchFile(ws, id, { content: LANGUAGES[file.language].starter }) : ws;
}

/**
 * Switches a file's language. The extension follows the language. An untouched starter is swapped for the new starter;
 * code the user wrote is kept as it is.
 */
export function changeLanguage(ws: IdeWorkspace, id: string, language: LanguageId): Result<{ workspace: IdeWorkspace; starterReplaced: boolean }> {
  const file = findFile(ws, id);
  if (!file) return { ok: false, error: "That file no longer exists." };
  if (file.language === language) return { ok: true, value: { workspace: ws, starterReplaced: false } };
  const starterReplaced = isUntouchedStarter(file);
  const base = language === "java" && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(file.base) ? "Main" : file.base;
  const candidate = fileName({ base, language });
  if (nameTaken(ws, candidate, id)) return { ok: false, error: `${candidate} already exists. Rename the file first.` };
  const content = starterReplaced ? LANGUAGES[language].starter : file.content;
  return { ok: true, value: { workspace: patchFile(ws, id, { language, base, content }), starterReplaced } };
}

export function setStdin(ws: IdeWorkspace, stdin: string): IdeWorkspace {
  return { ...ws, stdin };
}

export function setPrefs(ws: IdeWorkspace, patch: Partial<EditorPrefs>): IdeWorkspace {
  return { ...ws, prefs: { ...ws.prefs, ...patch } };
}

export function setPanelHeight(ws: IdeWorkspace, height: number): IdeWorkspace {
  const clamped = Math.min(PANEL_MAX_HEIGHT, Math.max(PANEL_MIN_HEIGHT, Math.round(height)));
  return { ...ws, panelHeight: clamped };
}

export function toggleExplorer(ws: IdeWorkspace): IdeWorkspace {
  return { ...ws, explorerOpen: !ws.explorerOpen };
}

export function workspaceBytes(ws: IdeWorkspace): number {
  return utf8Bytes(JSON.stringify(ws));
}

const prefsSchema = z.object({
  fontSize: z.union([z.literal(12), z.literal(13), z.literal(14), z.literal(16)]),
  tabSize: z.union([z.literal(2), z.literal(4)]),
  wordWrap: z.boolean(),
});

const fileSchema = z.object({
  id: z.string().min(1).max(64),
  base: z.string().min(1).max(MAX_NAME_LENGTH).regex(NAME_PATTERN),
  language: z.enum(LANGUAGE_IDS),
  content: z.string().max(MAX_STORED_FILE_CHARS),
});

/** Forgiving on the preferences and layout (defaults are used), strict on the files, which hold the user's code. */
const workspaceSchema = z.object({
  version: z.literal(1),
  files: z.array(fileSchema).min(1).max(MAX_FILES),
  activeId: z.string(),
  openIds: z.array(z.string()).max(MAX_FILES),
  stdin: z.string().max(MAX_STDIN_BYTES),
  prefs: prefsSchema.catch(DEFAULT_PREFS),
  panelHeight: z.number().catch(DEFAULT_PANEL_HEIGHT),
  explorerOpen: z.boolean().catch(true),
});

/** Returns a usable workspace or null. Null means the stored data is unreadable and must not be trusted. */
export function parseWorkspace(raw: unknown): IdeWorkspace | null {
  const parsed = workspaceSchema.safeParse(raw);
  if (!parsed.success) return null;
  const data = parsed.data;
  const ids = new Set(data.files.map((f) => f.id));
  if (ids.size !== data.files.length) return null;
  const openIds = data.openIds.filter((id) => ids.has(id));
  const activeId = ids.has(data.activeId) ? data.activeId : data.files[0].id;
  return {
    version: 1,
    files: data.files,
    activeId,
    openIds: openIds.length > 0 ? openIds : [activeId],
    stdin: data.stdin,
    prefs: data.prefs,
    panelHeight: Math.min(PANEL_MAX_HEIGHT, Math.max(PANEL_MIN_HEIGHT, Math.round(data.panelHeight))),
    explorerOpen: data.explorerOpen,
  };
}

export function serializeWorkspace(ws: IdeWorkspace): string {
  return JSON.stringify(ws);
}
