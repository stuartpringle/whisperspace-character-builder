import { useEffect, useState } from "react";
import type { CharacterSheet } from "../model/character";
import type { GearData, GearType } from "../model/gearCatalog";
import { armourFromCatalog, inventoryFromCatalog, weaponFromCatalog } from "../model/catalogGear";
import { activeArmour, armourList, withArmours } from "../model/armour";
import { featFromOption, type FeatOption } from "../model/rulesTables";
import { fetchCharacter, listCharacters, saveCharacter, type CharacterSummary } from "../platform/characterApi";
import { describeCharacterSaveError } from "../app/constants";
import { rememberCloudRevision } from "../storage/local";
import { Modal } from "../ui/Modal";
import { LoadError } from "../ui/LoadError";
import type { CatalogRow } from "./catalogTypes";

const INVENTORY_TYPE: Partial<Record<CatalogRow["homebrewKind"], GearType>> = {
  item: "item",
  cyberware: "cyberware",
  narcotic: "narcotics",
  rig: "hacker_gear",
  software: "hacker_gear",
};

type Addition = { apply: (sheet: CharacterSheet) => CharacterSheet; cost: number };

/**
 * What adding a Library entry does to a character, with what it costs; null for kinds that don't go
 * on a sheet this way (loot tables, encounters, nanomancy and empathy, which have their own steps).
 * The same conversions the builder's Equipment and Feats steps use.
 */
export function sheetAddition(row: CatalogRow, gear: GearData): Addition | null {
  const entry = row.entry as Record<string, unknown> & { name: string };
  const cost = Number(entry.cost) > 0 ? Number(entry.cost) : 0;
  if (row.homebrewKind === "weapon") {
    const weapon = weaponFromCatalog(entry as Parameters<typeof weaponFromCatalog>[0]);
    return { cost, apply: (sheet) => ({ ...sheet, weapons: [...(sheet.weapons ?? []), weapon] }) };
  }
  if (row.homebrewKind === "armour") {
    const armour = armourFromCatalog(entry as Parameters<typeof armourFromCatalog>[0]);
    return { cost, apply: (sheet) => ({ ...sheet, ...withArmours([...armourList(sheet), armour], activeArmour(sheet)?.id) }) };
  }
  const inventoryType = INVENTORY_TYPE[row.homebrewKind];
  if (inventoryType) {
    const item = inventoryFromCatalog(gear, inventoryType, (entry.id as string | undefined) ?? entry.name);
    return item ? { cost, apply: (sheet) => ({ ...sheet, inventory: [...(sheet.inventory ?? []), item] }) } : null;
  }
  if (row.homebrewKind === "feat") {
    const feat = featFromOption(entry as unknown as FeatOption & { gameplayEffects?: string[] });
    return { cost: 0, apply: (sheet) => (sheet.feats ?? []).some((f) => f.name?.trim().toLowerCase() === feat.name.toLowerCase()) ? sheet : { ...sheet, feats: [...(sheet.feats ?? []), feat] } };
  }
  return null;
}

/** Library → "Add to my character…": pick one of your saved characters; it's saved with the entry added. */
export function AddToCharacterDialog({ row, addition, onClose }: { row: CatalogRow; addition: Addition; onClose: () => void }) {
  const [characters, setCharacters] = useState<CharacterSummary[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pay, setPay] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const load = () => {
    setLoadFailed(false);
    listCharacters()
      .then((list) => setCharacters([...list].sort((a, b) => (a.name || "").localeCompare(b.name || ""))))
      .catch(() => setLoadFailed(true));
  };
  useEffect(load, []);

  const add = async (character: CharacterSummary) => {
    setBusy(true);
    setError(null);
    try {
      const sheet = await fetchCharacter(character.id);
      // Saved over the copy just read (a change made elsewhere since then is a conflict, not lost).
      rememberCloudRevision(sheet.id, sheet.updatedAt);
      if (pay && (sheet.credits ?? 0) < addition.cost) {
        setError(`${sheet.name || "That character"} has ${sheet.credits ?? 0} credits; it costs ${addition.cost}.`);
        return;
      }
      const next = addition.apply(sheet);
      if (next === sheet) {
        setDone(`${sheet.name || "That character"} already has ${row.name}.`);
        return;
      }
      const result = await saveCharacter({ ...next, credits: pay ? (sheet.credits ?? 0) - addition.cost : next.credits, updatedAt: new Date().toISOString() });
      if (!result.ok) {
        setError(describeCharacterSaveError(result));
        return;
      }
      rememberCloudRevision(result.sheet.id, result.sheet.updatedAt);
      setDone(`Added ${row.name} to ${sheet.name || "the character"}.`);
    } catch {
      setError("Couldn't add it. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={`Add ${row.name} to a character`} onClose={onClose} closeDisabled={busy}>
      <div className="stack">
        {loadFailed ? (
          <LoadError message="Couldn't load your characters." onRetry={load} />
        ) : characters === null ? (
          <p className="muted">Loading…</p>
        ) : characters.length ? (
          <>
            {addition.cost ? (
              <label className="inline-check">
                <input type="checkbox" checked={pay} onChange={(e) => setPay(e.target.checked)} /> Pay for it ({addition.cost} credits from the character&apos;s)
              </label>
            ) : null}
            <ul className="pick-list">
              {characters.map((c) => (
                <li key={c.id}>
                  <button type="button" className="ghost" disabled={busy} onClick={() => void add(c)}>
                    {c.name || "Unnamed Character"}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="muted">You have no characters saved to your account yet.</p>
        )}
        {error ? <p className="error">{error}</p> : null}
        {done ? <p className="success" role="status">{done}</p> : null}
      </div>
    </Modal>
  );
}
