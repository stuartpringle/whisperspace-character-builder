import type { BuilderApp } from "../useBuilderApp";
import { GameplayEffectEditor } from "../../ui/GameplayEffectEditor";

/** Feats: pick from the rules feat table or write your own. */
export function FeatsStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    nanomancyUnlocked,
    empathPaths,
    featOptions,
    featPick,
    setFeatPick,
    addRulesFeat,
    addFeat,
    updateFeat,
    removeFeat,
    gameplayTargets,
    gameplayLabel,
  } = app;
  return (
    <div className="stack">
      {featOptions.length > 0 ? (
        <div className="stack">
          <label htmlFor="feat-pick">Feats from the rules</label>
          <div className="inline wrap">
            <select id="feat-pick" value={featPick} onChange={(e) => setFeatPick(e.target.value)}>
              <option value="">Choose a feat…</option>
              {Array.from(new Set(featOptions.map((f) => f.category))).map((category) => (
                <optgroup key={category} label={category}>
                  {featOptions
                    .filter((f) => f.category === category)
                    .map((f) => {
                      const taken = (sheet.feats ?? []).some((feat) => feat.name?.trim().toLowerCase() === f.name.toLowerCase());
                      return (
                        <option key={f.name} value={f.name} disabled={taken}>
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
              disabled={!featPick}
              onClick={() => {
                const option = featOptions.find((f) => f.name === featPick);
                if (option) addRulesFeat(option);
              }}
            >
              Add feat
            </button>
            <button className="ghost" onClick={addFeat}>
              Add custom feat
            </button>
          </div>
          {featPick ? (
            <p className="muted">{featOptions.find((f) => f.name === featPick)?.description}</p>
          ) : null}
        </div>
      ) : (
        <div className="inline wrap">
          <button className="ghost" onClick={addFeat}>
            Add Feat
          </button>
        </div>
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
