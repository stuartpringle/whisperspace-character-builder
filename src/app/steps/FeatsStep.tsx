import { useMemo } from "react";
import type { BuilderApp } from "../useBuilderApp";
import { FEATS_PATH } from "../paths";
import { homebrewLabel, type FeatEntry } from "../../model/homebrew";

/** Picker value of a feat: homebrew ids are unique, rules feats go by name. */
const featKey = (f: FeatEntry) => f.id ?? f.name;
import { GameplayEffectEditor } from "../../ui/GameplayEffectEditor";
import { LoadError } from "../../ui/LoadError";

/** Feats: pick from the rules feat table or write your own. */
export function FeatsStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    nanomancyUnlocked,
    empathPaths,
    pickableFeats,
    featPick,
    setFeatPick,
    addRulesFeat,
    addFeat,
    updateFeat,
    removeFeat,
    gameplayTargets,
    gameplayLabel,
  } = app;
  // Rules feats by category, then your homebrew in one group.
  const groups = useMemo(() => {
    const byGroup = new Map<string, FeatEntry[]>();
    for (const f of pickableFeats) {
      const group = f.homebrew ? homebrewLabel(f.homebrew) ?? "Homebrew" : f.category || "Other";
      byGroup.set(group, [...(byGroup.get(group) ?? []), f]);
    }
    return [...byGroup.entries()];
  }, [pickableFeats]);
  const picked = pickableFeats.find((f) => featKey(f) === featPick);
  return (
    <div className="stack">
      {pickableFeats.length > 0 ? (
        <div className="stack">
          <label htmlFor="feat-pick">Feats from the rules and your homebrew</label>
          <div className="inline wrap">
            <select id="feat-pick" value={featPick} onChange={(e) => setFeatPick(e.target.value)}>
              <option value="">Choose a feat…</option>
              {groups.map(([group, feats]) => (
                <optgroup key={group} label={group}>
                  {feats.map((f) => {
                    const taken = (sheet.feats ?? []).some((feat) => feat.name?.trim().toLowerCase() === f.name.toLowerCase());
                    return (
                      <option key={featKey(f)} value={featKey(f)} disabled={taken}>
                        {f.name}
                        {f.requirement ? ` (${f.requirement})` : ""}
                        {taken ? " ✓" : ""}
                      </option>
                    );
                  })}
                </optgroup>
              ))}
            </select>
            <button
              className="primary"
              disabled={!picked}
              onClick={() => {
                if (picked) addRulesFeat(picked);
              }}
            >
              Add feat
            </button>
            <button className="ghost" onClick={addFeat}>
              Add custom feat
            </button>
          </div>
          {picked ? <p className="muted">{picked.description}</p> : null}
          <p className="muted">
            Make your own feats, or copy ones others share, on the <a href={FEATS_PATH} target="_blank" rel="noreferrer">Feats page ↗</a>.
          </p>
        </div>
      ) : (
        <>
          {app.rulesStatus === "error" ? <LoadError message="Couldn't load the rules' feats: you can still write your own." onRetry={app.retryRulesData} /> : null}
          {app.rulesStatus === "loading" ? <p className="muted">Loading the feats…</p> : null}
          <div className="inline wrap">
            <button className="ghost" onClick={addFeat}>
              Add custom feat
            </button>
          </div>
        </>
      )}
      {nanomancyUnlocked ? (
        <p className="muted">The Nanomancy feat adds a Nanomancy step after this one.</p>
      ) : null}
      {empathPaths.length > 0 ? (
        <p className="muted">Empath feats add an Empathy step listing their abilities.</p>
      ) : null}
      {(sheet.feats ?? []).length === 0 ? (
        <p className="muted">No feats added yet.</p>
      ) : (
        <div className="stack">
          {(sheet.feats ?? []).map((feat, featIndex) => (
            <div key={`feat-${featIndex}`} className="reset-block">
              <div className="inline wrap">
                <div style={{ flex: 1 }}>
                  <label>Name</label>
                  <input aria-label="Name"
                    value={feat.name ?? ""}
                    onChange={(e) => updateFeat(featIndex, { name: e.target.value })}
                  />
                </div>
                <button className="ghost danger" onClick={() => removeFeat(featIndex)}>
                  Remove
                </button>
              </div>
              <label>Description</label>
              <textarea aria-label="Description"
                value={feat.description ?? ""}
                onChange={(e) => updateFeat(featIndex, { description: e.target.value })}
              />
              <GameplayEffectEditor
                effects={feat.gameplayEffects}
                onChange={(next) => updateFeat(featIndex, { gameplayEffects: next })}
                targets={gameplayTargets}
                labelFor={gameplayLabel}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
