import { isInstalledImplant, isRunningImplant } from "@whisperspace/sdk";
import { EMPATHIC_ABILITIES, empathPathKeyLabel, isWhisperspaceMediaUrl } from "@whisperspace/sdk";
import type { AttributeKey, CharacterSheet } from "../model/character";
import { ATTRIBUTE_FULL_LABELS, ATTRIBUTE_LABELS } from "../model/labels";
import { activeArmour, armourList } from "../model/armour";
import { empathPathsFor } from "../model/empathy";
import { fieldLabel, hasNanomancyFeat, type NanomancyField } from "../model/nanomancy";

const isEquipped = (weapon: CharacterSheet["weapons"][number]) => Boolean(weapon.keywordParams?.equipped);

/** A card of name / value rows, with "None" when empty. */
function Rows({ title, rows }: { title: string; rows: Array<{ key: string; label: string; value?: string | number }> }) {
  return (
    <section className="review-card">
      <h3>{title}</h3>
      <ul className="review-list">
        {rows.length ? (
          rows.map((row) => (
            <li key={row.key}>
              <span>{row.label}</span>
              {row.value !== undefined ? <strong>{row.value}</strong> : null}
            </li>
          ))
        ) : (
          <li>
            <span>None</span>
          </li>
        )}
      </ul>
    </section>
  );
}

/**
 * One character's sheet as cards: pictures (when it has them), attributes, skills, equipment, health, feats, empathy and (once
 * learned) nanomancy. The Review step and the character page (/character/:id) both show it.
 */
export function CharacterSummaryCards({ sheet, skillLabelById }: { sheet: CharacterSheet; skillLabelById: Record<string, string> }) {
  const armours = armourList(sheet);
  const equippedArmour = activeArmour(sheet);
  const empathPaths = empathPathsFor(sheet);
  const addedAbilities = sheet.empathy?.abilities ?? [];
  const feats = (sheet.feats ?? []).filter((feat) => feat.name?.trim());
  // Only the API's own media: a file edited by hand can't make the page load pictures from elsewhere.
  const pictures = (["portrait", "token"] as const).filter((kind) => isWhisperspaceMediaUrl(sheet.images?.[kind]));
  return (
    <div className="review-grid">
      {pictures.length ? (
        <section className="review-card review-pictures">
          <h3>Pictures</h3>
          <div className="npc-image-slots">
            {pictures.map((kind) => (
              <img key={kind} src={sheet.images![kind]} alt={`${sheet.name || "Unnamed Character"} ${kind}`} className={`npc-image-preview ${kind}`} />
            ))}
          </div>
        </section>
      ) : null}
      <Rows
        title="Attributes"
        rows={Object.keys(ATTRIBUTE_LABELS).map((key) => ({ key, label: ATTRIBUTE_FULL_LABELS[key as AttributeKey], value: sheet.attributes[key as AttributeKey] }))}
      />
      <Rows
        title="Skills"
        rows={Object.entries(sheet.skills ?? {})
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([key, rank]) => ({ key, label: skillLabelById[key] ?? key, value: rank }))}
      />
      <Rows
        title="Equipment"
        rows={[
          ...armours.map((armour, i) => ({ key: `a-${armour.id ?? i}`, label: armour.name || "Armour", value: equippedArmour?.id === armour.id ? "Armour (Equipped)" : "Armour" })),
          ...(sheet.weapons ?? []).map((weapon, i) => ({ key: `w-${weapon.id ?? i}`, label: weapon.name || "Unnamed Weapon", value: isEquipped(weapon) ? "Weapon (Equipped)" : "Weapon" })),
          ...(sheet.inventory ?? []).map((item, i) => ({ key: `i-${item.id ?? i}`, label: item.name || "Unnamed Item", value: isInstalledImplant(item) ? `cyberware (installed${isRunningImplant(item) ? "" : ", shut down"})` : item.type })),
        ]}
      />
      <Rows
        title="Health"
        rows={[
          { key: "stress", label: "Stress (Current)", value: sheet.stress?.current ?? 0 },
          { key: "light", label: "Wounds (Light)", value: sheet.wounds?.light ?? 0 },
          { key: "moderate", label: "Wounds (Moderate)", value: sheet.wounds?.moderate ?? 0 },
          { key: "heavy", label: "Wounds (Heavy)", value: sheet.wounds?.heavy ?? 0 },
        ]}
      />
      <section className="review-card">
        <h3>Feats</h3>
        {feats.length ? (
          <ul className="review-list review-feats">
            {feats.map((feat, i) => (
              <li key={`${feat.name}-${i}`}>
                <strong>{feat.name}</strong>
                {feat.description?.trim() ? <small className="muted pre-wrap">{feat.description.trim()}</small> : null}
              </li>
            ))}
          </ul>
        ) : (
          <ul className="review-list">
            <li>
              <span>None</span>
            </li>
          </ul>
        )}
      </section>
      {/* Like Nanomancy, Empathy shows only once a feat grants it. */}
      {empathPaths.length ? (
        <Rows
          title="Empathy"
          rows={empathPaths.flatMap((path) =>
            [...EMPATHIC_ABILITIES.filter((a) => a.path === path), ...addedAbilities.filter((a) => a.path === path)].map((ability) => ({
              key: `${path}-${ability.id}`,
              label: ability.name,
              value: empathPathKeyLabel(path),
            }))
          )}
        />
      ) : null}
      {hasNanomancyFeat(sheet) ? (
        <Rows
          title="Nanomancy"
          rows={[
            { key: "field", label: "Primary Field", value: sheet.nanomancy?.primaryField ? fieldLabel(sheet.nanomancy.primaryField as NanomancyField) : "-" },
            { key: "nd", label: "Preferred ND", value: sheet.nanomancy?.preferredND ?? "-" },
            { key: "effects", label: "Known Effects", value: (sheet.nanomancy?.knownEffects ?? []).length + (sheet.nanomancy?.customEffects ?? []).length },
          ]}
        />
      ) : null}
    </div>
  );
}
