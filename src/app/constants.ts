// App-wide constants, types and small helpers for the builder (steps, pages, storage keys, shared nav).
import type { BuilderStep, CharacterSheet } from "../model/character";


export const STEPS: { id: BuilderStep; label: string; hint: string }[] = [
  { id: "origin", label: "Origin", hint: "Concept and start" },
  { id: "archetype", label: "Archetype", hint: "Background and role" },
  { id: "feats", label: "Feats", hint: "Core advantages" },
  { id: "nanomancy", label: "Nanomancy", hint: "Field and effects" },
  { id: "empathy", label: "Empathy", hint: "Empathic abilities" },
  { id: "skills", label: "Skills & Attributes", hint: "Ranks and derived profile" },
  { id: "equipment", label: "Equipment", hint: "Loadout and credits" },
  { id: "review", label: "Review", hint: "Summary" },
];

export const STEP_KEY = "ws_builder_step";

/** The builder keeps its step in the URL (`/?step=equipment`), so refresh, links and Back work. */
export const STEP_PARAM = "step";

export function isBuilderStep(value: unknown): value is BuilderStep {
  return STEPS.some((s) => s.id === value);
}

/** The step named in the URL, else the last one used in this browser, else Origin. */
export function initialBuilderStep(): BuilderStep {
  const fromUrl = new URLSearchParams(window.location.search).get(STEP_PARAM);
  if (isBuilderStep(fromUrl)) return fromUrl;
  const saved = localStorage.getItem(STEP_KEY);
  return isBuilderStep(saved) ? saved : "origin";
}

/** Characters per account (and on this device). The API doesn't report a limit. */
export const CHARACTER_LIMIT = 20;

export const CHARACTER_VISIBILITY_PREFS_KEY = "ws_character_visibility_preferences_v1";

export const CHARACTER_GROUPS_KEY = "ws_character_groups_v1";

export const SHARED_NAV_SRC = "https://whisperspace.com/nav/main-menu.v1.json";

export const SHARED_NAV_FALLBACK: SharedNavItem[] = [
  { id: "home", label: "Home", href: "https://whisperspace.com/#home" },
  { id: "about", label: "About", href: "https://whisperspace.com/#about" },
  { id: "rules", label: "Rules", href: "https://whisperspace.com/#system" },
  { id: "archetypes", label: "Archetypes", href: "https://whisperspace.com/#archetypes" },
  { id: "faq", label: "FAQ", href: "https://whisperspace.com/#faq" },
  { id: "builder", label: "Builder", href: "https://builder.whisperspace.com/", hosts: ["builder.whisperspace.com"] },
  { id: "contact", label: "Get In Touch", href: "https://whisperspace.com/#contact", cta: true },
];

export type SaveTarget = "cloud" | "local";

export type AppPage = "builder" | "view" | "characters" | "settings" | "bestiary" | "gear" | "feats" | "pregens" | "encounters" | "modules" | "moderation" | "connect" | "owlbear";

export type SharedNavItem = {
  id: string;
  label: string;
  href: string;
  hosts?: string[];
  path?: string;
  hash?: string;
  cta?: boolean;
};

export type SortDirection = "asc" | "desc";

export type CharacterSortKey =
  | "name"
  | "updatedAt"
  | "skillPoints"
  | "phys"
  | "ref"
  | "soc"
  | "ment"
  | "weapon"
  | "armour";

export type CharacterSummaryEntry = {
  id: string;
  name: string;
  updatedAt: string;
  visibility?: "private" | "public";
  tags?: string[];
};

export type EditorAction = { type: "add" } | { type: "edit"; id: string; name: string } | { type: "local"; id: string; name: string };

export const clampInt = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)));

/**
 * The character as the save bar counts it (ui/countChanges.ts): one change per field, per skill rank,
 * per Nanomantic Effect known and per feat, weapon, armour, item or ability added, removed or changed.
 * Not counted: the timestamps and the values the rules API calculates from the rest (attributes, Cool
 * Under Fire), which can update on their own.
 */
export function sheetChangeFields(sheet: CharacterSheet): Record<string, unknown> {
  const { updatedAt: _u, createdAt: _c, attributes: _a, skills, nanomancy, empathy, stress, ...rest } = sheet;
  const { knownEffects, customEffects, ...nano } = nanomancy ?? {};
  const fields: Record<string, unknown> = { ...rest, stress: { ...stress, cuf: undefined }, nanomancy: nano };
  for (const [id, rank] of Object.entries(skills ?? {})) if (rank) fields[`skill:${id}`] = rank;
  for (const id of knownEffects ?? []) fields[`nanomancy:${id}`] = true;
  fields.customEffects = customEffects ?? [];
  fields.empathyAbilities = empathy?.abilities ?? [];
  return fields;
}

/** A readable message for a failed cloud save (the API's error code is in `error`). */
export function describeCharacterSaveError(result: { error: string; status?: number; details?: unknown }): string {
  switch (result.error) {
    case "unauthenticated":
    case "unauthorized":
      return "You're logged out. Log in again, then save.";
    case "csrf_mismatch":
      return "Your session expired. Reload the page, log in if asked, then save again.";
    case "forbidden":
      return "You can only save characters you own. Use \"Save as new character\" to keep a copy.";
    case "validation_failed": {
      const first = Array.isArray(result.details) ? result.details[0] : undefined;
      return `The server rejected this character${typeof first === "string" ? `: ${first}` : "."}`;
    }
    default:
      return result.status ? `Save failed (${result.error}, HTTP ${result.status}).` : `Save failed (${result.error}).`;
  }
}
