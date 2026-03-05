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

type PlatformClientLike = {
  getAuthSession?: () => Promise<unknown>;
  listCharacters?: () => Promise<unknown>;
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

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { credentials: "include" });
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
