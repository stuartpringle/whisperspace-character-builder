import { Modal } from "../../ui/Modal";
import { AbilityList } from "../../ui/AbilityList";
import { NANOMANCY_FIELDS, fieldLabel, type NanomancyField } from "../../model/nanomancy";
import type { BuilderApp } from "../useBuilderApp";

/** Nanomancy: primary field and known effects (shown once the Nanomancy feat is taken). */
export function NanomancyStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    nanomancyUnlocked,
    nanomancyEffectsKnown,
    nanomancyAddOpen,
    setNanomancyAddOpen,
    nanomancyAddEffectId,
    setNanomancyAddEffectId,
    updateNanomancy,
    nanomancyEffectMeta,
    knownNanomancyEffects,
    availableNanomancyEffects,
    addKnownNanomancyEffect,
    removeKnownNanomancyEffect,
  } = app;
  const selected = availableNanomancyEffects.find((effect) => effect.id === nanomancyAddEffectId);
  return (
    <div className="stack">
      <h3>Nanomancy</h3>
      {!nanomancyUnlocked ? (
        <p className="muted">
          Add the feat named <strong>Nanomancy</strong> in the Feats step to unlock this section.
        </p>
      ) : (
        <>
          <div>
            <label htmlFor="nanomancy-field">Primary field</label>
            <select
              id="nanomancy-field"
              value={sheet.nanomancy?.primaryField ?? ""}
              onChange={(e) => updateNanomancy({ primaryField: (e.target.value || undefined) as NanomancyField | undefined })}
            >
              <option value="">Select field…</option>
              {NANOMANCY_FIELDS.map((field) => (
                <option key={field} value={field}>
                  {fieldLabel(field)}
                </option>
              ))}
            </select>
            <p className="muted">
              Nanomancy checks roll 1d12 + MENT + current Stress. Effects from another field add <strong>+1 penalty die</strong>.
            </p>
          </div>

          <div className="inline wrap" style={{ alignItems: "center", justifyContent: "space-between" }}>
            <h4 style={{ margin: 0 }}>
              Known effects ({knownNanomancyEffects.length} of {nanomancyEffectsKnown})
            </h4>
            {knownNanomancyEffects.length < nanomancyEffectsKnown && availableNanomancyEffects.length > 0 ? (
              <button className="ghost" onClick={() => setNanomancyAddOpen(true)}>
                Add effect
              </button>
            ) : null}
          </div>
          <p className="muted">Each Nanomancy feat gives one effect from your field and one from another field.</p>
          <AbilityList
            items={knownNanomancyEffects.map((effect) => ({
              id: effect.id,
              name: effect.name,
              meta: nanomancyEffectMeta(effect),
              body: <p>{effect.summary}</p>,
            }))}
            onRemove={removeKnownNanomancyEffect}
            empty="No known effects selected yet."
          />

          {nanomancyAddOpen ? (
            <Modal title="Add Nanomantic Effect" onClose={() => setNanomancyAddOpen(false)} titleAs="h3">
              <div className="stack">
                <div>
                  <label htmlFor="nanomancy-add">Effect</label>
                  <select id="nanomancy-add" value={nanomancyAddEffectId} onChange={(e) => setNanomancyAddEffectId(e.target.value)}>
                    {availableNanomancyEffects.map((effect) => (
                      <option key={effect.id} value={effect.id}>
                        {effect.name} ({fieldLabel(effect.field)}{effect.homebrew ? ", homebrew" : ""})
                      </option>
                    ))}
                  </select>
                </div>
                {selected ? (
                  <>
                    <p className="muted">{nanomancyEffectMeta(selected)}</p>
                    <p>{selected.summary}</p>
                  </>
                ) : null}
                <div className="inline wrap">
                  <button className="primary" onClick={() => addKnownNanomancyEffect(nanomancyAddEffectId)} disabled={!nanomancyAddEffectId}>
                    Add effect
                  </button>
                </div>
              </div>
            </Modal>
          ) : null}
        </>
      )}
    </div>
  );
}
