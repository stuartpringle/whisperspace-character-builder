import type { CharacterSheet } from "../model/character";
import { createPlatformClient } from "@whisperspace/sdk/platform-client";
import {
  deleteCharacterViaPlatformClient,
  fetchCharacterViaPlatformClient,
  listCharactersViaPlatformClient,
  saveCharacterViaPlatformClient,
} from "../platform/client";
import { CHARACTER_API_BASE } from "../model/api";
import { validateCharacterRecordV1 } from "../model/validate";
import { cloudRevision } from "./local";

const API_BASE =
  (import.meta as any).env?.VITE_CHARACTER_API_BASE || CHARACTER_API_BASE;

/** The CSRF token the character API set in the ws_csrf cookie, if any. */
export function readCsrfCookie(): string | undefined {
  const csrf = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("ws_csrf="));
  return csrf ? decodeURIComponent(csrf.split("=").slice(1).join("=")) : undefined;
}

function authHeaders(opts?: { includeApiKey?: boolean; includeCsrf?: boolean }) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (opts?.includeApiKey) {
    const apiKey = localStorage.getItem("ws_character_api_key");
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  }
  if (opts?.includeCsrf) {
    const csrf = readCsrfCookie();
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  return headers;
}

function getAdminClient() {
  const apiKey = localStorage.getItem("ws_character_api_key") || undefined;
  return createPlatformClient({
    characterApiBase: API_BASE,
    auth: apiKey ? { bearerToken: apiKey } : undefined,
    credentials: "include",
  });
}

export type CharacterSummary = Pick<CharacterSheet, "id" | "name" | "updatedAt"> & {
  visibility?: "private" | "public";
  tags?: string[];
};

export type SaveResponse =
  | { ok: true; sheet: CharacterSheet }
  | { ok: false; error: string; status?: number; details?: unknown; conflict?: CharacterSheet };

export type AdminListResponse = {
  count: number;
  items: Array<{
    id: string;
    name: string;
    created_at: string;
    updated_at: string;
  }>;
};

export async function listCharacters(): Promise<CharacterSummary[]> {
  const payload = await listCharactersViaPlatformClient(API_BASE);
  return payload.map((entry) => ({
    ...entry,
    tags: Array.isArray(entry?.tags)
      ? entry.tags.filter((tag): tag is string => typeof tag === "string")
      : [],
  }));
}

export async function fetchCharacter(id: string): Promise<CharacterSheet> {
  return fetchCharacterViaPlatformClient(id, API_BASE);
}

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
  const sanitized: CharacterSheet = {
    ...sheet,
    weapons: (sheet.weapons ?? []).map(({ gameplayEffects, ...weapon }) => weapon),
    armour: sheet.armour
      ? (({ gameplayEffects, ...armour }) => armour)(sheet.armour)
      : undefined,
    inventory: (sheet.inventory ?? []).map((item) => {
      const { gameplayEffects, ...rest } = item as CharacterSheet["inventory"][number] & {
        gameplayEffects?: string[];
      };
      return rest as CharacterSheet["inventory"][number];
    }),
    feats: (sheet.feats ?? []).map(({ gameplayEffects, ...feat }) => feat),
  };
  const validation = validateCharacterRecordV1(sanitized);
  if (!validation.ok) {
    return { ok: false, error: `validation_failed: ${validation.errors[0]}` };
  }

  const useOptimisticLock = opts?.useOptimisticLock ?? true;
  const csrfHeader = authHeaders({ includeCsrf: true });

  return saveCharacterViaPlatformClient(sanitized, {
    apiBase: API_BASE,
    visibility: opts?.visibility,
    csrfToken: csrfHeader["X-CSRF-Token"],
    create: opts?.create,
    fallbackToCreate: opts?.fallbackToCreate,
    force: opts?.force,
    // The server copy this browser last loaded or saved; else (never loaded here) the sheet's own time.
    ifUnmodifiedSince: useOptimisticLock ? cloudRevision(sanitized.id) ?? sanitized.updatedAt : undefined,
  });
}

export async function deleteCharacter(id: string): Promise<void> {
  const csrfHeader = authHeaders({ includeCsrf: true });
  await deleteCharacterViaPlatformClient(id, {
    apiBase: API_BASE,
    csrfToken: csrfHeader["X-CSRF-Token"],
  });
}

export async function adminListCharacters(): Promise<AdminListResponse> {
  return (await getAdminClient().listAdminCharacters()) as AdminListResponse;
}

export async function adminDeleteAll(): Promise<{ ok: boolean; deleted: number }> {
  return (await getAdminClient().deleteAllCharacters()) as { ok: boolean; deleted: number };
}
