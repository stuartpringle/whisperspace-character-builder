import {
  NPC_WHISPER_TOUCHED_TYPES,
  type NpcRecordV1,
  type NpcType,
} from "@whisperspace/sdk";

export function newNpcId(): string {
  return crypto.randomUUID();
}

export function blankNpc(type: NpcType = "human"): NpcRecordV1 {
  const now = new Date().toISOString();
  return {
    id: newNpcId(),
    version: 1,
    name: "",
    tier: 1,
    type,
    competencies: {},
    attacks: [],
    armour: [],
    specials: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Tag on NPCs another app made through the integration API (rules-api integrations.php). */
export const INTEGRATION_DRAFT_TAG = "transcribinator";

/** An integration's blank draft that its owner hasn't saved yet: the editor offers to discard it. */
export function isUntouchedIntegrationDraft(npc: NpcRecordV1): boolean {
  return Boolean(npc.tags?.includes(INTEGRATION_DRAFT_TAG)) && Boolean(npc.createdAt) && npc.createdAt === npc.updatedAt;
}

export function canBeWhisperTouched(type: NpcType): boolean {
  return NPC_WHISPER_TOUCHED_TYPES.includes(type);
}

function trimmed(value: string | undefined): string | undefined {
  const t = value?.trim();
  return t ? t : undefined;
}

/**
 * The record as it should be saved: empty optional fields dropped, +0
 * Competencies unlisted, manifestations removed from non-Whisper-Touched NPCs.
 */
export function cleanNpc(npc: NpcRecordV1): NpcRecordV1 {
  const out: NpcRecordV1 = {
    ...npc,
    name: npc.name.trim(),
    faction: trimmed(npc.faction),
    description: trimmed(npc.description),
    notes: trimmed(npc.notes),
    competencies: Object.fromEntries(
      Object.entries(npc.competencies).filter(([, v]) => typeof v === "number" && v !== 0)
    ),
    tags: npc.tags?.map((t) => t.trim()).filter(Boolean),
  };
  if (!canBeWhisperTouched(out.type) || !out.whisperTouched) delete out.whisperTouched;
  if (out.tactics && !out.tactics.text.trim()) delete out.tactics;
  else if (out.tactics) out.tactics = { name: trimmed(out.tactics.name), text: out.tactics.text.trim() };
  for (const key of ["attacks", "armour", "specials", "tags"] as const) {
    if (!out[key]?.length) delete out[key];
  }
  // A note on AI use only goes with saying AI was used.
  if (out.aiUse !== "some") delete out.aiUse;
  out.aiNote = out.aiUse ? trimmed(out.aiNote) : undefined;
  for (const key of ["faction", "description", "notes", "aiNote"] as const) {
    if (out[key] === undefined) delete out[key];
  }
  if (out.tactics && out.tactics.name === undefined) delete out.tactics.name;
  return out;
}

/** Stable comparison key for unsaved-changes detection (ignores timestamps and images). */
/** The fields Save changes: the cleaned record without its timestamps and images (those are saved on their own). */
export function npcSavedFields(npc: NpcRecordV1): Record<string, unknown> {
  const { createdAt: _c, updatedAt: _u, images: _i, ...rest } = cleanNpc(npc);
  return rest;
}

export function npcFingerprint(npc: NpcRecordV1): string {
  return JSON.stringify(npcSavedFields(npc));
}
