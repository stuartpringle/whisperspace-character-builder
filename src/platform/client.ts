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

type PlatformClientLike = {
  getAuthSession?: () => Promise<unknown>;
  getAuthCsrf?: () => Promise<unknown>;
  listCharacters?: () => Promise<unknown>;
  getCharacter?: (id: string) => Promise<unknown>;
  createCharacter?: (record: unknown, options?: Record<string, unknown>) => Promise<unknown>;
  updateCharacter?: (id: string, record: unknown, options?: Record<string, unknown>) => Promise<unknown>;
  deleteCharacter?: (id: string, csrfToken?: string) => Promise<unknown>;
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

async function requestJsonAllowError(url: string, init?: RequestInit): Promise<{ res: Response; payload: any }> {
  const res = await fetch(url, {
    credentials: "include",
    ...(init ?? {}),
  });
  let payload: any = {};
  try {
    payload = await res.json();
  } catch {
    payload = {};
  }
  return { res, payload };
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

  const payload = (await requestJson(`${normalizedBase}/auth/session`)) as BuilderAuthSession;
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
  const normalizedBase = normalizeCharacterApiBase(apiBase);
  const { res, payload } = await requestJsonAllowError(`${normalizedBase}/auth/${mode}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return { ok: res.ok && !payload?.error, payload };
}

export async function logoutViaPlatformClient(
  apiBase?: string,
  csrfToken?: string
): Promise<boolean> {
  const normalizedBase = normalizeCharacterApiBase(apiBase);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (csrfToken) headers["X-CSRF-Token"] = csrfToken;

  const res = await fetch(`${normalizedBase}/auth/logout`, {
    method: "POST",
    headers,
    credentials: "include",
  });
  return res.ok;
}

export async function passwordRequestViaPlatformClient(
  email: string,
  apiBase?: string
): Promise<{ ok: boolean; payload: BuilderPasswordActionResult }> {
  const normalizedBase = normalizeCharacterApiBase(apiBase);
  const { res, payload } = await requestJsonAllowError(`${normalizedBase}/auth/password/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return { ok: res.ok && !payload?.error, payload };
}

export async function passwordResetViaPlatformClient(
  token: string,
  newPassword: string,
  apiBase?: string
): Promise<{ ok: boolean; payload: BuilderPasswordActionResult }> {
  const normalizedBase = normalizeCharacterApiBase(apiBase);
  const { res, payload } = await requestJsonAllowError(`${normalizedBase}/auth/password/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, newPassword }),
  });
  return { ok: res.ok && !payload?.error, payload };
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

  const payload = await requestJson(`${normalizedBase}/characters`);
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

  return (await requestJson(`${normalizedBase}/characters/${encodeURIComponent(id)}`)) as CharacterSheet;
}

export async function saveCharacterViaPlatformClient(
  sheet: CharacterSheet,
  opts?: BuilderSaveOptions
): Promise<BuilderSaveResult> {
  const normalizedBase = normalizeCharacterApiBase(opts?.apiBase);
  const isCreate = opts?.create === true;
  const params = new URLSearchParams();
  if (opts?.visibility) params.set("visibility", opts.visibility);
  const query = params.toString();
  const querySuffix = query ? `?${query}` : "";

  const makeHeaders = (includeOptimisticLock: boolean): Record<string, string> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (opts?.csrfToken) headers["X-CSRF-Token"] = opts.csrfToken;
    if (includeOptimisticLock && opts?.ifUnmodifiedSince) {
      headers["If-Unmodified-Since"] = opts.ifUnmodifiedSince;
    }
    return headers;
  };

  const factory = await loadSdkClientFactory();
  if (factory) {
    const client = factory({ characterApiBase: normalizedBase, credentials: "include" });
    try {
      if (isCreate && typeof client.createCharacter === "function") {
        return {
          ok: true,
          sheet: (await client.createCharacter(sheet, {
            visibility: opts?.visibility,
            csrfToken: opts?.csrfToken,
          })) as CharacterSheet,
        };
      }
      if (!isCreate && typeof client.updateCharacter === "function") {
        return {
          ok: true,
          sheet: (await client.updateCharacter(sheet.id, sheet, {
            visibility: opts?.visibility,
            csrfToken: opts?.csrfToken,
            ifUnmodifiedSince: opts?.ifUnmodifiedSince,
          })) as CharacterSheet,
        };
      }
    } catch {
      // Preserve current behavior below, including conflict detection and update->create fallback.
    }
  }

  let res = await fetch(
    isCreate
      ? `${normalizedBase}/characters${querySuffix}`
      : `${normalizedBase}/characters/${encodeURIComponent(sheet.id)}${querySuffix}`,
    {
      method: isCreate ? "POST" : "PUT",
      headers: makeHeaders(!isCreate),
      credentials: "include",
      body: JSON.stringify(sheet),
    }
  );

  if (res.status === 409) {
    const payload = (await res.json().catch(() => ({}))) as { current?: CharacterSheet };
    return { ok: false, error: "conflict", conflict: payload.current };
  }

  if (res.status === 404 && !isCreate && opts?.fallbackToCreate) {
    res = await fetch(`${normalizedBase}/characters${querySuffix}`, {
      method: "POST",
      headers: makeHeaders(false),
      credentials: "include",
      body: JSON.stringify(sheet),
    });
  }

  if (!res.ok) {
    throw new Error("Failed to save character");
  }

  return { ok: true, sheet: (await res.json()) as CharacterSheet };
}

export async function deleteCharacterViaPlatformClient(
  id: string,
  opts?: { apiBase?: string; csrfToken?: string }
): Promise<void> {
  const normalizedBase = normalizeCharacterApiBase(opts?.apiBase);
  const factory = await loadSdkClientFactory();

  if (factory) {
    const client = factory({ characterApiBase: normalizedBase, credentials: "include" });
    if (typeof client.deleteCharacter === "function") {
      await client.deleteCharacter(id, opts?.csrfToken);
      return;
    }
  }

  const headers: Record<string, string> = {};
  if (opts?.csrfToken) headers["X-CSRF-Token"] = opts.csrfToken;

  const res = await fetch(`${normalizedBase}/characters/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers,
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error("Failed to delete character");
  }
}
