import { createPlatformClient } from "@whisperspace/sdk/platform-client";
import type { CharacterSheet } from "../model/character";
import { CHARACTER_API_BASE } from "../model/api";

export type BuilderAuthSession = {
  user: { id: string; email: string } | null;
  csrfToken?: string;
  characterLimit?: number;
  limits?: { characterLimit?: number; maxCharacters?: number; characters?: number };
};

export type BuilderCharacterSummary = Pick<CharacterSheet, "id" | "name" | "updatedAt"> & {
  visibility?: "private" | "public";
  tags?: string[];
};

export type BuilderAuthAction = "signup" | "login";

export type BuilderAuthResult = {
  user?: { id: string; email: string };
  error?: string;
};

export type BuilderPasswordActionResult = {
  ok?: boolean;
  error?: string;
};

export type BuilderSaveResult =
  | { ok: true; sheet: CharacterSheet }
  | { ok: false; error: string; conflict?: CharacterSheet };

export type BuilderSaveOptions = {
  apiBase?: string;
  visibility?: "private" | "public";
  ifUnmodifiedSince?: string;
  csrfToken?: string;
  create?: boolean;
  fallbackToCreate?: boolean;
};

function normalizeCharacterApiBase(base?: string): string {
  const raw = (base && base.trim()) || CHARACTER_API_BASE;
  return raw.replace(/\/+$/, "");
}

function getPlatformClient(apiBase?: string) {
  return createPlatformClient({
    characterApiBase: normalizeCharacterApiBase(apiBase),
    credentials: "include",
  });
}

async function requestJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, {
    credentials: "include",
    ...(init ?? {}),
  });
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  if (res.status === 204) return {};
  return res.json();
}

function toSummaryArray(payload: unknown): BuilderCharacterSummary[] {
  if (!Array.isArray(payload)) return [];
  return payload.map((entry) => {
    const e = (entry ?? {}) as Record<string, unknown>;
    return {
      id: String(e.id ?? ""),
      name: typeof e.name === "string" ? e.name : "",
      updatedAt: typeof e.updatedAt === "string" ? e.updatedAt : "",
      visibility: e.visibility === "public" || e.visibility === "private" ? e.visibility : undefined,
      tags: Array.isArray(e.tags)
        ? e.tags.filter((tag): tag is string => typeof tag === "string")
        : [],
    };
  });
}

export async function getAuthSessionViaPlatformClient(apiBase?: string): Promise<BuilderAuthSession> {
  const payload = (await getPlatformClient(apiBase).getAuthSession()) as BuilderAuthSession;
  return {
    user: payload?.user ?? null,
    csrfToken: payload?.csrfToken,
    characterLimit: payload?.characterLimit,
    limits: payload?.limits,
  };
}

export async function authActionViaPlatformClient(
  mode: BuilderAuthAction,
  email: string,
  password: string,
  apiBase?: string
): Promise<{ ok: boolean; payload: BuilderAuthResult }> {
  const client = getPlatformClient(apiBase);
  const payload =
    mode === "login"
      ? ((await client.login(email, password)) as BuilderAuthResult)
      : ((await client.signup(email, password)) as BuilderAuthResult);
  return { ok: !payload?.error, payload };
}

export async function logoutViaPlatformClient(
  apiBase?: string,
  csrfToken?: string
): Promise<boolean> {
  const payload = await getPlatformClient(apiBase).logout(csrfToken);
  return payload.ok === true;
}

export async function passwordRequestViaPlatformClient(
  email: string,
  apiBase?: string
): Promise<{ ok: boolean; payload: BuilderPasswordActionResult }> {
  const payload = (await getPlatformClient(apiBase).requestPasswordReset(
    email
  )) as BuilderPasswordActionResult;
  return { ok: !payload?.error, payload };
}

export async function passwordResetViaPlatformClient(
  token: string,
  newPassword: string,
  apiBase?: string
): Promise<{ ok: boolean; payload: BuilderPasswordActionResult }> {
  const payload = (await getPlatformClient(apiBase).resetPassword(
    token,
    newPassword
  )) as BuilderPasswordActionResult;
  return { ok: !payload?.error, payload };
}

export async function listCharactersViaPlatformClient(apiBase?: string): Promise<BuilderCharacterSummary[]> {
  const payload = await getPlatformClient(apiBase).listCharacters();
  return toSummaryArray(payload);
}

export async function fetchCharacterViaPlatformClient(
  id: string,
  apiBase?: string
): Promise<CharacterSheet> {
  return (await getPlatformClient(apiBase).getCharacter(id)) as CharacterSheet;
}

export async function saveCharacterViaPlatformClient(
  sheet: CharacterSheet,
  opts?: BuilderSaveOptions
): Promise<BuilderSaveResult> {
  const result = await getPlatformClient(opts?.apiBase).saveCharacter(sheet.id, sheet, {
    visibility: opts?.visibility,
    csrfToken: opts?.csrfToken,
    create: opts?.create,
    fallbackToCreate: opts?.fallbackToCreate,
    ifUnmodifiedSince: opts?.ifUnmodifiedSince,
  });
  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      conflict: result.conflict as CharacterSheet | undefined,
    };
  }
  return { ok: true, sheet: result.record as CharacterSheet };
}

export async function deleteCharacterViaPlatformClient(
  id: string,
  opts?: { apiBase?: string; csrfToken?: string }
): Promise<void> {
  await getPlatformClient(opts?.apiBase).deleteCharacter(id, opts?.csrfToken);
}
