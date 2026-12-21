import { useState } from "react";
import { Modal } from "../ui/Modal";
import {
  NPC_TIER_RULES,
  NPC_TYPE_LABELS,
  formatNpcWounds,
  listNpcCompetencies,
  resolveNpcStats,
  type NpcRecordV1,
  type NpcSpecial,
  formatNpcArmour,
  formatNpcAttack,
  resolveNpcArmour,
  resolveNpcAttack,
  type NpcGearData,
} from "@whisperspace/sdk";
import { AiLabel } from "../ui/AiUse";
import type { ContentAiMade } from "@whisperspace/sdk";

const KIND_LABELS: Record<string, string> = {
  unsettling: "Unsettling Manifestation",
  lesser: "Lesser Manifestation",
  greater: "Greater Manifestation",
};

function specialLabel(special: NpcSpecial): string | null {
  const kind = special.kind ?? "special";
  if (kind === "special") return null;
  const label = KIND_LABELS[kind];
  return kind === "greater" && special.cost && special.cost > 1 ? `${label}, ${special.cost} slots` : label;
}

/** The rules' NPC stat block layout. */
export function NpcStatBlock({ npc, gear, aiMade }: { npc: NpcRecordV1; gear: NpcGearData; /** What the API knows was made with AI (meta.aiMade). */ aiMade?: ContentAiMade }) {
  const [showAll, setShowAll] = useState(false);
  const [portraitOpen, setPortraitOpen] = useState(false);
  const stats = resolveNpcStats(npc);
  const competencies = listNpcCompetencies(npc);
  const listed = competencies.filter((c) => c.listed);
  const typeLine = [NPC_TYPE_LABELS[npc.type], npc.faction].filter(Boolean).join(", ");

  return (
    // The wrapper is a size container: the portrait goes beside the text only when the stat
    // block itself is wide enough (not in the editor's preview column).
    <div className="npc-statblock-wrap">
    <article className={`npc-statblock${npc.images?.portrait ? " has-portrait" : ""}`}>
      {npc.images?.portrait && (
        <button type="button" className="npc-portrait-thumb" onClick={() => setPortraitOpen(true)} title="View full size">
          <img src={npc.images.portrait} alt={`${npc.name} portrait`} />
        </button>
      )}
      {portraitOpen && npc.images?.portrait && (
        <Modal title={npc.name || "Portrait"} onClose={() => setPortraitOpen(false)} cardClassName="npc-portrait-card">
          <img className="npc-portrait-full" src={npc.images.portrait} alt={`${npc.name} portrait`} />
        </Modal>
      )}
      <div className="npc-statblock-main">
      <header className="npc-statblock-head">
        {npc.images?.token && <img className="npc-statblock-token" src={npc.images.token} alt={`${npc.name} token`} />}
        <div>
          <h2>{npc.name || "Unnamed NPC"}</h2>
          <p className="npc-subline">
            <strong>Tier {npc.tier}</strong> ({NPC_TIER_RULES[npc.tier].typical}) · {typeLine}
            {npc.whisperTouched && <span className="tag-chip npc-whisper-chip">Whisper-Touched</span>}
            <AiLabel full item={{ aiUse: npc.aiUse, aiNote: npc.aiNote, aiMade }} />
          </p>
        </div>
      </header>

      <dl className="npc-vitals">
        <div><dt>Movement</dt><dd>{stats.movement} ft</dd></div>
        <div><dt>Wounds</dt><dd>{formatNpcWounds(stats.wounds)}</dd></div>
        <div><dt>Stress</dt><dd>0 / {stats.stressLimit}</dd></div>
      </dl>

      <section>
        <h4>Competencies</h4>
        {showAll ? (
          <ul className="npc-competencies all">
            {competencies.map((c) => (
              <li key={c.id} className={c.listed ? "" : "muted"}>{c.label} {c.value >= 0 ? "+" : ""}{c.value}</li>
            ))}
          </ul>
        ) : (
          <ul className="npc-competencies">
            {listed.length ? listed.map((c) => <li key={c.id}>{c.label} +{c.value}</li>) : <li className="muted">None listed</li>}
          </ul>
        )}
        <p className="muted npc-note">
          {showAll ? "" : "Unlisted Competencies: +0. "}
          <button type="button" className="link-button" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show listed only" : "Show all"}
          </button>
        </p>
      </section>

      {(npc.attacks?.length ?? 0) > 0 && (
        <section>
          <h4>Attacks</h4>
          <ul>
            {npc.attacks!.map((attack, i) => {
              const resolved = resolveNpcAttack(attack, gear);
              return (
                <li key={i}>
                  <strong>{resolved.name}</strong> — {formatNpcAttack(resolved)}
                  {resolved.missing && <span className="npc-warning"> (weapon no longer in the rules)</span>}
                  {attack.notes && <span className="muted"> · {attack.notes}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(npc.armour?.length ?? 0) > 0 && (
        <section>
          <h4>Armour</h4>
          <ul>
            {npc.armour!.map((armour, i) => {
              const resolved = resolveNpcArmour(armour, gear);
              return (
                <li key={i}>
                  <strong>{resolved.name}</strong> — {formatNpcArmour(resolved)}
                  {armour.source === "natural" && <span className="muted"> (natural)</span>}
                  {resolved.missing && <span className="npc-warning"> (armour no longer in the rules)</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(npc.specials?.length ?? 0) > 0 && (
        <section>
          <h4>Specials</h4>
          <ul>
            {npc.specials!.map((special, i) => (
              <li key={i}>
                <strong>{special.name}</strong>
                {specialLabel(special) && <span className="muted"> ({specialLabel(special)})</span>} — {special.effect}
              </li>
            ))}
          </ul>
        </section>
      )}

      {npc.tactics && (
        <section>
          <h4>Tactics</h4>
          <p>{npc.tactics.name && <strong>{npc.tactics.name} — </strong>}{npc.tactics.text}</p>
        </section>
      )}

      {npc.description && (
        <section>
          <h4>Description</h4>
          <p className="npc-prose">{npc.description}</p>
        </section>
      )}
      {npc.notes && (
        <section>
          <h4>GM Notes</h4>
          <p className="npc-prose">{npc.notes}</p>
        </section>
      )}
    </div>
    </article>
    </div>
  );
}
