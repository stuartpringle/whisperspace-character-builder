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

export type AuthUser = { id: string; email: string; isAdmin?: boolean };
type ErrorPayload = { ok?: boolean; error?: string };

export async function getAuthSession(): Promise<{ user: AuthUser | null; csrfToken?: string }> {
  const payload = (await client.getAuthSession()) as { user?: AuthUser | null; csrfToken?: string };
  return { user: payload?.user ?? null, csrfToken: payload?.csrfToken };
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

/** Gameplay-effect tags live in the builder only; the cloud record doesn't carry them. */
export function stripGameplayEffectsForCloud(sheet: CharacterSheet): CharacterSheet {
  const strip = <T extends { gameplayEffects?: unknown }>(entry: T): T => {
    const { gameplayEffects: _effects, ...rest } = entry;
    return rest as T;
  };
  return {
    ...sheet,
    weapons: (sheet.weapons ?? []).map(strip),
    armour: sheet.armour ? strip(sheet.armour) : undefined,
    armours: sheet.armours ? sheet.armours.map(strip) : sheet.armours,
    inventory: (sheet.inventory ?? []).map(strip),
    feats: (sheet.feats ?? []).map(strip),
  };
}

/** Put the builder-only gameplay-effect tags back onto the record the server returned. */
export function mergeGameplayEffectsFromLocal(
  persistedSheet: CharacterSheet,
  localSheet: CharacterSheet
): CharacterSheet {
  const weaponEffectsByKey = new Map<string, string[]>();
  (localSheet.weapons ?? []).forEach((weapon, index) => {
    if (!weapon.gameplayEffects?.length) return;
    const key = `${weapon.id ?? ""}|${weapon.name ?? ""}|${weapon.skillId ?? ""}|${index}`;
    weaponEffectsByKey.set(key, weapon.gameplayEffects);
  });
  const inventoryEffectsByKey = new Map<string, string[]>();
  (localSheet.inventory ?? []).forEach((item, index) => {
    if (!item.gameplayEffects?.length) return;
    const key = `${item.id ?? ""}|${item.type}|${item.name ?? ""}|${index}`;
    inventoryEffectsByKey.set(key, item.gameplayEffects);
  });
  const armourEffectsByKey = new Map<string, string[]>();
  (localSheet.armours ?? []).forEach((armour, index) => {
    if (!armour.gameplayEffects?.length) return;
    const key = `${armour.id ?? ""}|${armour.name ?? ""}|${index}`;
    armourEffectsByKey.set(key, armour.gameplayEffects);
  });
  const featEffectsByKey = new Map<string, string[]>();
  (localSheet.feats ?? []).forEach((feat, index) => {
    if (!feat.gameplayEffects?.length) return;
    const key = `${feat.name ?? ""}|${feat.description ?? ""}|${index}`;
    featEffectsByKey.set(key, feat.gameplayEffects);
  });

  return {
    ...persistedSheet,
    weapons: (persistedSheet.weapons ?? []).map((weapon, index) => {
      const key = `${weapon.id ?? ""}|${weapon.name ?? ""}|${weapon.skillId ?? ""}|${index}`;
      const gameplayEffects = weaponEffectsByKey.get(key);
      return gameplayEffects?.length ? { ...weapon, gameplayEffects } : weapon;
    }),
    armour: persistedSheet.armour
      ? {
          ...persistedSheet.armour,
          gameplayEffects: localSheet.armour?.gameplayEffects,
        }
      : persistedSheet.armour,
    armours: (persistedSheet.armours ?? []).map((armour, index) => {
      const key = `${armour.id ?? ""}|${armour.name ?? ""}|${index}`;
      const gameplayEffects = armourEffectsByKey.get(key);
      return gameplayEffects?.length ? { ...armour, gameplayEffects } : armour;
    }),
    inventory: (persistedSheet.inventory ?? []).map((item, index) => {
      const key = `${item.id ?? ""}|${item.type}|${item.name ?? ""}|${index}`;
      const gameplayEffects = inventoryEffectsByKey.get(key);
      return gameplayEffects?.length ? { ...item, gameplayEffects } : item;
    }),
    feats: (persistedSheet.feats ?? []).map((feat, index) => {
      const key = `${feat.name ?? ""}|${feat.description ?? ""}|${index}`;
      const gameplayEffects = featEffectsByKey.get(key);
      return gameplayEffects?.length ? { ...feat, gameplayEffects } : feat;
    }),
  };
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
  const record = stripGameplayEffectsForCloud(sheet);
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
