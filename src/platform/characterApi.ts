// The builder's one way to the character API (accounts and saved characters), over the SDK
// platform client. Cookies carry the session; state-changing calls send the ws_csrf cookie
// back as X-CSRF-Token.
import { createPlatformClient } from "@whisperspace/sdk/platform-client";
import type { CharacterSheet } from "../model/character";
import { CHARACTER_API_BASE } from "../model/api";
import { validateCharacterRecordV1 } from "@whisperspace/sdk";
import { cloudRevision } from "../storage/local";

/** The API base: VITE_CHARACTER_API_BASE (the dev server uses its /character-api proxy), else production. */
export const CHARACTER_API_URL = (
  ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_CHARACTER_API_BASE || CHARACTER_API_BASE) as string
).replace(/\/+$/, "");

const client = createPlatformClient({ characterApiBase: CHARACTER_API_URL, credentials: "include" });

/** The CSRF token the character API set in the ws_csrf cookie, if any. */
export function readCsrfCookie(): string | undefined {
  const csrf = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("ws_csrf="));
  return csrf ? decodeURIComponent(csrf.split("=").slice(1).join("=")) : undefined;
}

// ---- accounts -----------------------------------------------------------------

/**
 * displayName: the public name shared content is credited to (null until chosen).
 * emailVerified: false until the address is confirmed (undefined from older APIs: treat as fine).
 */
export type AuthUser = { id: string; email: string; emailVerified?: boolean; isAdmin?: boolean; displayName?: string | null; hasPassword?: boolean; preferences?: Record<string, unknown>; characterLimit?: number };
type ErrorPayload = { ok?: boolean; error?: string; email?: string };

export async function getAuthSession(): Promise<{ user: AuthUser | null; csrfToken?: string }> {
  const payload = (await client.getAuthSession()) as { user?: AuthUser | null; csrfToken?: string };
  return { user: payload?.user ?? null, csrfToken: payload?.csrfToken };
}

/** Sets the account's public display name; resolves to the saved name or an error code/message. */
export async function setDisplayName(name: string): Promise<{ displayName: string } | { error: string; message?: string }> {
  const result = await client.setDisplayName(name, readCsrfCookie());
  if (result.ok) return { displayName: result.data.displayName };
  const message = (result.details as { message?: unknown } | undefined)?.message;
  return { error: result.error, message: typeof message === "string" ? message : undefined };
}

export async function authenticate(
  mode: "signup" | "login",
  email: string,
  password: string
): Promise<{ user?: AuthUser; error?: string }> {
  const payload = (mode === "login" ? await client.login(email, password) : await client.signup(email, password)) as {
    user?: AuthUser;
    error?: string;
  };
  return payload ?? { error: "auth_failed" };
}

export async function logout(): Promise<boolean> {
  return (await client.logout(readCsrfCookie())).ok === true;
}

export async function requestPasswordReset(email: string): Promise<ErrorPayload> {
  return ((await client.requestPasswordReset(email)) as ErrorPayload) ?? {};
}

export async function resetPassword(token: string, newPassword: string): Promise<ErrorPayload> {
  return ((await client.resetPassword(token, newPassword)) as ErrorPayload) ?? {};
}

/** Sets some of the account's preferences (null removes one); the rest stay. */
export function updateAccountPreferences(changes: Record<string, unknown | null>) {
  return client.updateAccountPreferences(changes, readCsrfCookie());
}

/** Confirms an email address with the token from the emailed link. */
export async function verifyEmail(token: string): Promise<ErrorPayload> {
  return ((await client.verifyEmail(token)) as ErrorPayload) ?? {};
}

/** Emails the signed-in account a new confirmation link. */
export async function resendEmailConfirmation(): Promise<ErrorPayload> {
  return ((await client.resendEmailConfirmation(readCsrfCookie())) as ErrorPayload) ?? {};
}

/** Passwords: at least this long (the API refuses shorter ones). */
export const PASSWORD_MIN_LENGTH = 8;

// ---- characters -----------------------------------------------------------------

export type CharacterSummary = Pick<CharacterSheet, "id" | "name" | "updatedAt"> & {
  visibility?: "private" | "public";
  tags: string[];
};

export type SaveResponse =
  | { ok: true; sheet: CharacterSheet }
  | { ok: false; error: string; status?: number; details?: unknown; conflict?: CharacterSheet };

export async function listCharacters(): Promise<CharacterSummary[]> {
  const payload = await client.listCharacters();
  if (!Array.isArray(payload)) return [];
  return payload.map((entry) => {
    const e = (entry ?? {}) as Record<string, unknown>;
    return {
      id: String(e.id ?? ""),
      name: typeof e.name === "string" ? e.name : "",
      updatedAt: typeof e.updatedAt === "string" ? e.updatedAt : "",
      visibility: e.visibility === "public" || e.visibility === "private" ? e.visibility : undefined,
      tags: Array.isArray(e.tags) ? e.tags.filter((tag): tag is string => typeof tag === "string") : [],
    };
  });
}

export async function fetchCharacter(id: string): Promise<CharacterSheet> {
  return (await client.getCharacter(id)) as CharacterSheet;
}

/**
 * Save a character. Updates are locked on the server copy this browser last loaded or saved
 * (If-Unmodified-Since), so a save made elsewhere since then comes back as a conflict;
 * `force` overwrites it.
 */
export async function saveCharacter(
  sheet: CharacterSheet,
  opts?: {
    force?: boolean;
    visibility?: "private" | "public";
    useOptimisticLock?: boolean;
    create?: boolean;
    fallbackToCreate?: boolean;
  }
): Promise<SaveResponse> {
  const record = sheet;
  // Gameplay-effect tags are part of the record (sdk schema allows them since 2026-12-05).
  const validation = validateCharacterRecordV1(record);
  if (!validation.ok) {
    return { ok: false, error: "validation_failed", details: validation.errors };
  }
  const useOptimisticLock = opts?.useOptimisticLock ?? true;
  const result = await client.saveCharacter(record.id, record, {
    visibility: opts?.visibility,
    csrfToken: readCsrfCookie(),
    create: opts?.create,
    fallbackToCreate: opts?.fallbackToCreate,
    force: opts?.force,
    // The server copy this browser last loaded or saved; else (never loaded here) the sheet's own time.
    ifUnmodifiedSince: useOptimisticLock ? cloudRevision(record.id) ?? record.updatedAt : undefined,
  });
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      status: result.status,
      details: result.details,
      conflict: result.conflict as CharacterSheet | undefined,
    };
  }
  return { ok: true, sheet: result.record as CharacterSheet };
}

export async function deleteCharacter(id: string): Promise<void> {
  await client.deleteCharacter(id, readCsrfCookie());
}
