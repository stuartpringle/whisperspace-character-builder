import { useEffect, useMemo, useState } from "react";
import { ENCOUNTER_MAX_COUNT, ENCOUNTER_MAX_GROUPS, type Encounter, type EncounterAmbush, type LootTable } from "@whisperspace/sdk";
import type { NpcSummary, PlatformClient } from "@whisperspace/sdk/platform-client";

/** The structured part of an encounter: who's in it, its loot, its ambush preset. */
export type EncounterParts = Pick<Encounter, "groups" | "loot" | "ambush">;

/**
 * The encounter editor's NPC groups (an NPC from your bestiary or the official one, how many, hidden
 * or not), a loot table (one of yours, carried whole) and an ambush preset. Picking an NPC stores a
 * snapshot of its record, so the encounter still works for people who can't see the NPC.
 */
export function EncounterField({
  value,
  onChange,
  client,
  lootTables,
}: {
  value: EncounterParts;
  onChange: (next: EncounterParts) => void;
  client: PlatformClient;
  lootTables: Array<LootTable & { id: string }>;
}) {
  const [npcs, setNpcs] = useState<NpcSummary[] | null>(null);
  const [picking, setPicking] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void client.listNpcs("default").then((r) => {
      if (!live) return;
      if (r.ok) setNpcs([...r.data.items].sort((a, b) => a.name.localeCompare(b.name)));
      else setError("Couldn't load your NPCs.");
    });
    return () => {
      live = false;
    };
  }, [client]);

  const mine = useMemo(() => (npcs ?? []).filter((n) => n.visibility !== "official"), [npcs]);
  const official = useMemo(() => (npcs ?? []).filter((n) => n.visibility === "official"), [npcs]);
  const setGroup = (i: number, patch: Partial<EncounterParts["groups"][number]>) =>
    onChange({ ...value, groups: value.groups.map((g, j) => (j === i ? { ...g, ...patch } : g)) });

  const add = async (id: string) => {
    setPicking("");
    if (!id) return;
    const existing = value.groups.findIndex((g) => g.npc.id === id);
    if (existing >= 0) return setGroup(existing, { count: Math.min(ENCOUNTER_MAX_COUNT, value.groups[existing].count + 1) });
    const r = await client.getNpc(id);
    if (!r.ok) return setError("Couldn't load that NPC.");
    setError(null);
    onChange({ ...value, groups: [...value.groups, { npc: { id, record: r.data.record }, count: 1 }] });
  };

  const setAmbush = (ambush: EncounterAmbush | undefined) => onChange({ ...value, ambush });
  const option = (n: NpcSummary) => <option key={n.id} value={n.id}>{n.name} (Tier {n.tier})</option>;

  return (
    <div className="encounter-field">
      {value.groups.length ? (
        <table className="loot-rows-table">
          <thead>
            <tr>
              <th>NPC</th>
              <th>How many</th>
              <th>Hidden</th>
              <th aria-label="Remove" />
            </tr>
          </thead>
          <tbody>
            {value.groups.map((g, i) => (
              <tr key={g.npc.id}>
                <td>{g.npc.record.name} <span className="muted">Tier {g.npc.record.tier}</span></td>
                <td>
                  <input type="number" min={1} max={ENCOUNTER_MAX_COUNT} aria-label={`How many ${g.npc.record.name}`} value={g.count}
                    onChange={(e) => setGroup(i, { count: Math.max(1, Math.min(ENCOUNTER_MAX_COUNT, Math.trunc(Number(e.target.value) || 1))) })} />
                </td>
                <td>
                  <input type="checkbox" aria-label={`${g.npc.record.name} hidden`} checked={!!g.hidden} onChange={(e) => setGroup(i, { hidden: e.target.checked || undefined })} />
                </td>
                <td>
                  <button type="button" className="ghost danger" aria-label={`Remove ${g.npc.record.name}`} onClick={() => onChange({ ...value, groups: value.groups.filter((_, j) => j !== i) })}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">No NPCs yet.</p>
      )}
      <select aria-label="Add an NPC" value={picking} disabled={!npcs || value.groups.length >= ENCOUNTER_MAX_GROUPS} onChange={(e) => void add(e.target.value)}>
        <option value="">{npcs ? "+ Add an NPC…" : "Loading NPCs…"}</option>
        {mine.length ? <optgroup label="Your NPCs">{mine.map(option)}</optgroup> : null}
        {official.length ? <optgroup label="Official">{official.map(option)}</optgroup> : null}
      </select>
      <small className="muted">Hidden NPCs start invisible to players (lying in wait); they still join the fight. Reveal them in Owlbear when they show themselves.</small>
      {error ? <p className="error">{error}</p> : null}

      <div className="encounter-extras">
        <label>
          <span>Loot</span>
          <select
            aria-label="Loot table"
            value={value.loot ? lootTables.find((t) => t.name === value.loot?.name)?.id ?? "current" : ""}
            onChange={(e) => {
              const t = lootTables.find((x) => x.id === e.target.value);
              onChange({ ...value, loot: t ? { name: t.name, rolls: t.rolls, rows: t.rows } : e.target.value === "current" ? value.loot : undefined });
            }}
          >
            <option value="">No loot table</option>
            {value.loot && !lootTables.some((t) => t.name === value.loot?.name) ? <option value="current">{value.loot.name}</option> : null}
            {lootTables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label>
          <span>Ambush</span>
          <select
            aria-label="Ambush"
            value={value.ambush?.ambushers ?? ""}
            onChange={(e) => setAmbush(e.target.value === "npc" || e.target.value === "pc" ? { ...value.ambush, ambushers: e.target.value } : undefined)}
          >
            <option value="">No ambush</option>
            <option value="npc">The NPCs ambush</option>
            <option value="pc">The characters ambush</option>
          </select>
        </label>
        {value.ambush ? (
          <label>
            <span>Severity</span>
            <select
              aria-label="Ambush severity"
              value={value.ambush.severity ?? ""}
              onChange={(e) => setAmbush({ ambushers: value.ambush!.ambushers, ...(e.target.value ? { severity: Number(e.target.value) } : {}) })}
            >
              <option value="">Roll it</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      <small className="muted">A loot table is copied in (later edits to it don't change the encounter).</small>
    </div>
  );
}
