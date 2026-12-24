import { useEffect, useMemo, useState } from "react";
import { ENCOUNTER_MAX_COUNT, ENCOUNTER_MAX_GROUPS, NPC_TIERS, NPC_TIER_RULES, NPC_TYPES, NPC_TYPE_LABELS, type Encounter, type EncounterAmbush, type LootTable, type NpcTier, type NpcType } from "@whisperspace/sdk";
import type { NpcSummary, PlatformClient } from "@whisperspace/sdk/platform-client";
import { blankNpc } from "../bestiary/draft";
import { csrfToken, describeNpcError } from "../bestiary/client";
import { NAME_MAX_LENGTH } from "../app/constants";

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
  // NPCs in your lists and lists you follow (others' public NPCs among them), by list.
  const [listed, setListed] = useState<Array<{ id: string; name: string; npcs: NpcSummary[] }>>([]);
  const [picking, setPicking] = useState("");
  /** Narrows the Add list by name (bestiaries get long). */
  const [search, setSearch] = useState("");
  /** "+ New NPC": a quick one made here (name, type, tier), finished later in the Bestiary. */
  const [quick, setQuick] = useState<{ name: string; type: NpcType; tier: NpcTier; busy: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const byName = (a: NpcSummary, b: NpcSummary) => a.name.localeCompare(b.name);
    void (async () => {
      const [own, lists] = await Promise.all([client.listNpcs("default"), client.listNpcLists()]);
      if (!live) return;
      if (!own.ok) return setError("Couldn't load your NPCs.");
      setNpcs([...own.data.items].sort(byName));
      // Your own NPCs, and the ones your copies stand in for ("my version"), aren't listed again.
      const known = new Set(own.data.items.flatMap((n) => (n.owned && n.sourceNpcId ? [n.id, n.sourceNpcId] : [n.id])));
      const all = lists.ok ? [...lists.data.items, ...(lists.data.following ?? [])] : [];
      const results = await Promise.all(all.map((list) => client.listNpcs("default", { list: list.id, gm: true })));
      const out: Array<{ id: string; name: string; npcs: NpcSummary[] }> = [];
      all.forEach((list, i) => {
        const r = results[i];
        if (!r.ok) return;
        const fresh = r.data.items.filter((n) => !known.has(n.id));
        fresh.forEach((n) => known.add(n.id));
        if (fresh.length) out.push({ id: list.id, name: list.name, npcs: fresh.sort(byName) });
      });
      if (live) setListed(out);
    })();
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
    // From a list you follow: the NPC as your version of that module has it.
    const fromList = listed.find((l) => l.npcs.some((n) => n.id === id))?.id;
    const r = await client.getNpc(id, fromList ? { list: fromList } : undefined);
    if (!r.ok) return setError("Couldn't load that NPC.");
    setError(null);
    onChange({ ...value, groups: [...value.groups, { npc: { id, record: r.data.record }, count: 1 }] });
  };

  const makeQuick = async () => {
    if (!quick || !quick.name.trim()) return;
    setQuick({ ...quick, busy: true });
    const record = { ...blankNpc(quick.type), name: quick.name.trim(), tier: quick.tier };
    const made = await client.createNpc(record, { csrfToken: csrfToken(), visibility: "private" });
    if (!made.ok) {
      setQuick({ ...quick, busy: false });
      return setError(`Couldn't make the NPC: ${describeNpcError(made)}`);
    }
    setError(null);
    setQuick(null);
    const { record: r, meta } = made.data;
    const summary: NpcSummary = { ...meta, id: r.id, name: r.name, tier: r.tier, type: r.type, whisperTouched: Boolean(r.whisperTouched), faction: r.faction ?? null, images: r.images ?? {}, tags: r.tags, updatedAt: r.updatedAt };
    setNpcs((prev) => [...(prev ?? []), summary].sort((a, b) => a.name.localeCompare(b.name)));
    onChange({ ...value, groups: [...value.groups, { npc: { id: made.data.record.id, record: made.data.record }, count: 1 }] });
  };

  // The table it carries: by the id it was taken from (older encounters: by name).
  const currentLoot = value.loot ? lootTables.find((t) => (value.loot?.sourceId ? t.id === value.loot.sourceId : t.name === value.loot?.name)) : undefined;
  const lootChanged = !!(value.loot && currentLoot && JSON.stringify({ n: currentLoot.name, r: currentLoot.rolls, rows: currentLoot.rows }) !== JSON.stringify({ n: value.loot.name, r: value.loot.rolls, rows: value.loot.rows }));
  // Each NPC is a snapshot from when it was added: offer to refresh it when the NPC has changed since.
  const summaryById = useMemo(() => new Map([...(npcs ?? []), ...listed.flatMap((l) => l.npcs)].map((n) => [n.id, n])), [npcs, listed]);
  const isStale = (g: EncounterParts["groups"][number]) => {
    const now = summaryById.get(g.npc.id)?.updatedAt;
    const then = (g.npc.record as { updatedAt?: string }).updatedAt;
    return !!(now && then && Date.parse(now) > Date.parse(then));
  };
  const refresh = async (i: number) => {
    const g = value.groups[i];
    const fromList = listed.find((l) => l.npcs.some((n) => n.id === g.npc.id))?.id;
    const r = await client.getNpc(g.npc.id, fromList ? { list: fromList } : undefined);
    if (!r.ok) return setError("Couldn't load that NPC.");
    setError(null);
    setGroup(i, { npc: { id: g.npc.id, record: r.data.record } });
  };

  const setAmbush = (ambush: EncounterAmbush | undefined) => onChange({ ...value, ambush });
  const option = (n: NpcSummary) => <option key={n.id} value={n.id}>{n.name} (Tier {n.tier})</option>;
  const needle = search.trim().toLowerCase();
  const matching = (list: NpcSummary[]) => (needle ? list.filter((n) => n.name.toLowerCase().includes(needle)) : list);
  const shownMine = matching(mine);
  const shownOfficial = matching(official);
  const shownListed = listed.map((l) => ({ ...l, npcs: matching(l.npcs) })).filter((l) => l.npcs.length);
  const shownCount = shownMine.length + shownOfficial.length + shownListed.reduce((sum, l) => sum + l.npcs.length, 0);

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
                <td>
                  {g.npc.record.name} <span className="muted">Tier {g.npc.record.tier}</span>
                  {isStale(g) ? (
                    <> <small className="balance-flag">changed since added</small> <button type="button" className="link-button" onClick={() => void refresh(i)}>Refresh</button></>
                  ) : null}
                </td>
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
      <div className="inline wrap">
        <input type="search" aria-label="Find an NPC to add" placeholder="Find an NPC…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Add an NPC" value={picking} disabled={!npcs || value.groups.length >= ENCOUNTER_MAX_GROUPS} onChange={(e) => void add(e.target.value)}>
          <option value="">{!npcs ? "Loading NPCs…" : needle ? (shownCount ? `+ Add one of ${shownCount} matching…` : "No NPCs match") : "+ Add an NPC…"}</option>
          {shownMine.length ? <optgroup label="Your NPCs">{shownMine.map(option)}</optgroup> : null}
          {shownOfficial.length ? <optgroup label="Official">{shownOfficial.map(option)}</optgroup> : null}
          {shownListed.map((l) => <optgroup key={l.id} label={`List: ${l.name}`}>{l.npcs.map(option)}</optgroup>)}
        </select>
        {quick ? null : (
          <button type="button" className="ghost" disabled={value.groups.length >= ENCOUNTER_MAX_GROUPS} onClick={() => setQuick({ name: "", type: "human", tier: 1, busy: false })}>
            + New NPC…
          </button>
        )}
      </div>
      {quick ? (
        <div className="inline wrap encounter-quick-npc" role="group" aria-label="New NPC">
          <input aria-label="New NPC name" placeholder="Name, e.g. Dock thug" maxLength={NAME_MAX_LENGTH} value={quick.name} autoFocus
            onChange={(e) => setQuick({ ...quick, name: e.target.value })}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void makeQuick(); } }} />
          <select aria-label="New NPC type" value={quick.type} onChange={(e) => setQuick({ ...quick, type: e.target.value as NpcType })}>
            {NPC_TYPES.map((t) => <option key={t} value={t}>{NPC_TYPE_LABELS[t]}</option>)}
          </select>
          <select aria-label="New NPC tier" value={quick.tier} onChange={(e) => setQuick({ ...quick, tier: Number(e.target.value) as NpcTier })}>
            {NPC_TIERS.map((t) => <option key={t} value={t} title={NPC_TIER_RULES[t].typical}>Tier {t}</option>)}
          </select>
          <button type="button" className="primary" disabled={quick.busy || !quick.name.trim()} onClick={() => void makeQuick()}>{quick.busy ? "Making…" : "Make and add"}</button>
          <button type="button" className="ghost" disabled={quick.busy} onClick={() => setQuick(null)}>Cancel</button>
          <small className="muted">Saved to your NPCs (private) with its tier&apos;s usual stats. Add Competencies, attacks and more in the Bestiary; then Refresh it here.</small>
        </div>
      ) : null}
      <small className="muted">Hidden NPCs start invisible to players (lying in wait); they still join the fight. Reveal them in Owlbear when they show themselves.</small>
      {error ? <p className="error">{error}</p> : null}

      <div className="encounter-extras">
        <label>
          <span>Loot</span>
          <select
            aria-label="Loot table"
            value={value.loot ? currentLoot?.id ?? "current" : ""}
            onChange={(e) => {
              const t = lootTables.find((x) => x.id === e.target.value);
              onChange({ ...value, loot: t ? { name: t.name, rolls: t.rolls, rows: t.rows, sourceId: t.id } : e.target.value === "current" ? value.loot : undefined });
            }}
          >
            <option value="">No loot table</option>
            {value.loot && !currentLoot ? <option value="current">{value.loot.name}</option> : null}
            {lootTables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        {lootChanged && currentLoot ? (
          <p className="muted">
            <small className="balance-flag">{currentLoot.name} has changed since it was added.</small>{" "}
            <button type="button" className="link-button" onClick={() => onChange({ ...value, loot: { name: currentLoot.name, rolls: currentLoot.rolls, rows: currentLoot.rows, sourceId: currentLoot.id } })}>Refresh</button>
          </p>
        ) : null}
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
