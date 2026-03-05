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

export type BuilderSaveResult =
  | { ok: true; sheet: CharacterSheet }
  | { ok: false; error: string; conflict?: CharacterSheet };

type PlatformClientLike = {
  getAuthSession?: () => Promise<unknown>;
  listCharacters?: () => Promise<unknown>;
  getCharacter?: (id: string) => Promise<unknown>;
};

let sdkClientFactoryPromise: Promise<((opts: any) => PlatformClientLike) | null> | null = null;

function normalizeCharacterApiBase(base?: string): string {
  const raw = (base && base.trim()) || CHARACTER_API_BASE;
  return raw.replace(/\/+$/, "");
}

async function loadSdkClientFactory(): Promise<((opts: any) => PlatformClientLike) | null> {
  if (!sdkClientFactoryPromise) {
    sdkClientFactoryPromise = (async () => {
      try {
        const mod = (await import("@whisperspace/sdk")) as Record<string, unknown>;
        const candidate = mod.createPlatformClient;
        return typeof candidate === "function"
          ? (candidate as (opts: any) => PlatformClientLike)
          : null;
      } catch {
        return null;
      }
    })();
  }
  return sdkClientFactoryPromise;
}

async function fetchJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, {
    credentials: "include",
    ...(init ?? {}),
  });
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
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
  const normalizedBase = normalizeCharacterApiBase(apiBase);
  const factory = await loadSdkClientFactory();

  if (factory) {
    const client = factory({ characterApiBase: normalizedBase, credentials: "include" });
    if (typeof client.getAuthSession === "function") {
      const payload = (await client.getAuthSession()) as BuilderAuthSession;
      return {
        user: payload?.user ?? null,
        csrfToken: payload?.csrfToken,
        characterLimit: payload?.characterLimit,
        limits: payload?.limits,
      };
    }
  }

  const payload = (await fetchJson(`${normalizedBase}/auth/session`)) as BuilderAuthSession;
  return {
    user: payload?.user ?? null,
    csrfToken: payload?.csrfToken,
    characterLimit: payload?.characterLimit,
    limits: payload?.limits,
  };
}

export async function listCharactersViaPlatformClient(apiBase?: string): Promise<BuilderCharacterSummary[]> {
  const normalizedBase = normalizeCharacterApiBase(apiBase);
  const factory = await loadSdkClientFactory();

  if (factory) {
    const client = factory({ characterApiBase: normalizedBase, credentials: "include" });
    if (typeof client.listCharacters === "function") {
      const payload = await client.listCharacters();
      return toSummaryArray(payload);
    }
  }

  const payload = await fetchJson(`${normalizedBase}/characters`);
  return toSummaryArray(payload);
}

export async function fetchCharacterViaPlatformClient(
  id: string,
  apiBase?: string
): Promise<CharacterSheet> {
  const normalizedBase = normalizeCharacterApiBase(apiBase);
  const factory = await loadSdkClientFactory();

  if (factory) {
    const client = factory({ characterApiBase: normalizedBase, credentials: "include" });
    if (typeof client.getCharacter === "function") {
      return (await client.getCharacter(id)) as CharacterSheet;
    }
  }

  return (await fetchJson(`${normalizedBase}/characters/${encodeURIComponent(id)}`)) as CharacterSheet;
}

export async function saveCharacterViaPlatformClient(
  sheet: CharacterSheet,
  opts?: {
    apiBase?: string;
    visibility?: "private" | "public";
    ifUnmodifiedSince?: string;
    csrfToken?: string;
  }
): Promise<BuilderSaveResult> {
  const normalizedBase = normalizeCharacterApiBase(opts?.apiBase);
  const params = new URLSearchParams();
  if (opts?.visibility) params.set("visibility", opts.visibility);
  const query = params.toString();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (opts?.csrfToken) headers["X-CSRF-Token"] = opts.csrfToken;
  if (opts?.ifUnmodifiedSince) headers["If-Unmodified-Since"] = opts.ifUnmodifiedSince;

  const res = await fetch(
    `${normalizedBase}/characters/${encodeURIComponent(sheet.id)}${query ? `?${query}` : ""}`,
    {
      method: "PUT",
      headers,
      credentials: "include",
      body: JSON.stringify(sheet),
    }
  );

  if (res.status === 409) {
    const payload = (await res.json().catch(() => ({}))) as { current?: CharacterSheet };
    return { ok: false, error: "conflict", conflict: payload.current };
  }

  if (!res.ok) {
    throw new Error("Failed to save character");
  }

  return { ok: true, sheet: (await res.json()) as CharacterSheet };
}
