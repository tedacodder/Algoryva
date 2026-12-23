/**
 * Shared limits for Cloud Studio. The browser and the server both read these, so a request the server would refuse is
 * refused before it leaves the page.
 */
export const MAX_CODE_BYTES = 64 * 1024;
export const MAX_STDIN_BYTES = 64 * 1024;
export const MAX_RUN_BODY_BYTES = 300 * 1024;
export const MAX_FILES = 20;
export const MAX_NAME_LENGTH = 40;
export const MAX_STORED_FILE_CHARS = 256 * 1024;
/** Per signed-in user. Each run is recorded by the shared AuthAttempt limiter, as the mobile API does. */
export const RUN_LIMIT = { max: 60, windowMs: 3_600_000 } as const;
/** Client-side guard so a stuck request never leaves the Run button locked. */
export const RUN_TIMEOUT_MS = 20_000;

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}
