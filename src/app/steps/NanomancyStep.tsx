import { Modal } from "../../ui/Modal";
import { RANGE_BANDS, NANOMANCY_FIELDS, NANOMANCY_EFFECTS, fieldLabel, type NanomancyField, type RangeBand } from "../../model/nanomancy";
import type { BuilderApp } from "../useBuilderApp";

/** Nanomancy: field, known effects and preferred ND (shown once the Nanomancy feat is taken). */
export function NanomancyStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    nanomancyUnlocked,
    nanomancyNetDice,
    setNanomancyNetDice,
    nanomancyEffectsKnown,
    setNanomancyEffectsKnown,
    nanomancyExpanded,
    setNanomancyExpanded,
    nanomancyTargets,
    setNanomancyTargets,
    nanomancyAddOpen,
    setNanomancyAddOpen,
    nanomancyAddEffectId,
    setNanomancyAddEffectId,
    nanomancyUseEffectId,
    setNanomancyUseEffectId,
    nanomancyRollResult,
    updateNanomancy,
    nanomancyEffectMeta,
    resolveNanomancyTarget,
    deriveNanomancyStats,
    resolveNanomancyUseSummary,
    knownNanomancyEffects,
    availableNanomancyEffects,
    getNanomancyConfig,
    patchNanomancyConfig,
    addKnownNanomancyEffect,
    removeKnownNanomancyEffect,
    rollNanomancyEffect,
  } = app;
  return (
    <div className="stack">
      <h3>Nanomancy Setup</h3>
      {!nanomancyUnlocked ? (
        <p className="muted">
          Add the feat named <strong>Nanomancy</strong> in the Feats tab to unlock this section.
        </p>
      ) : (
        <>
          <div className="grid two">
            <div>
              <label>Primary Field</label>
              <select aria-label="Primary Field"
                value={sheet.nanomancy?.primaryField ?? ""}
                onChange={(e) =>
                  updateNanomancy({
                    primaryField: (e.target.value || undefined) as NanomancyField | undefined,
                  })
                }
              >
                <option value="">Select field...</option>
                {NANOMANCY_FIELDS.map((field) => (
                  <option key={field} value={field}>
                    {fieldLabel(field)}
                  </option>
                ))}
              </select>
              <p className="muted">
                Off-field effects add <strong>+1 penalty die</strong> to the check.
              </p>
            </div>
            <div>
              <label>Current ND (0-4)</label>
              <input aria-label="Current ND (0-4)"
                type="number"
                min={0}
                max={4}
                value={sheet.nanomancy?.preferredND ?? 2}
                onChange={(e) => updateNanomancy({ preferredND: Number(e.target.value) || 0 })}
              />
            </div>
          </div>

          <div className="stack">
            <div className="inline wrap" style={{ alignItems: "flex-end", justifyContent: "space-between" }}>
              <div className="inline wrap" style={{ alignItems: "flex-end" }}>
                <div>
                  <label>Nanomantic Effects Known</label>
                  <input aria-label="Nanomantic Effects Known"
                    type="number"
                    min={0}
                    value={nanomancyEffectsKnown}
                    onChange={(e) => setNanomancyEffectsKnown(Math.max(0, Math.trunc(Number(e.target.value || 0))))}
                  />
                </div>
                <div>
                  <label>Bonus / Penalty Dice</label>
                  <select aria-label="Bonus / Penalty Dice"
                    value={nanomancyNetDice}
                    onChange={(e) => setNanomancyNetDice(Number(e.target.value) as -2 | -1 | 0 | 1 | 2)}
                  >
                    <option value={-2}>-2</option>
                    <option value={-1}>-1</option>
                    <option value={0}>0</option>
                    <option value={1}>+1</option>
                    <option value={2}>+2</option>
                  </select>
                </div>
              </div>
              {(sheet.nanomancy?.knownEffects?.length ?? 0) < nanomancyEffectsKnown &&
                availableNanomancyEffects.length > 0 ? (
                  <button className="ghost" onClick={() => setNanomancyAddOpen(true)}>
                    Add Effect
                  </button>
              ) : null}
            </div>

            {(sheet.nanomancy?.knownEffects?.length ?? 0) <= 0 ? (
              <p className="muted">No known effects selected yet.</p>
            ) : (
              <div className="stack">
                {knownNanomancyEffects.map((effect) => {
                  const cfg = getNanomancyConfig(effect);
                  const derived = deriveNanomancyStats(effect, cfg);
                  const expanded = Boolean(nanomancyExpanded[effect.id]);
                  const targetName = resolveNanomancyTarget(effect.id);
                  return (
                    <div key={effect.id} className="reset-block">
                      <div
                        className="inline wrap"
                        style={{ justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
                        onClick={(event) => {
                          const target = event.target as HTMLElement;
                          if (target.closest("[data-no-expand='true']")) return;
                          setNanomancyExpanded((prev) => ({ ...prev, [effect.id]: !expanded }));
                        }}
                      >
                        <div className="inline wrap" style={{ gap: 10 }}>
                          <h4 style={{ marginBottom: 0 }}>{effect.name}</h4>
                          <span className="muted">DC {derived.dc}</span>
                          <span className="muted">{cfg.rangeBand}</span>
                          <span className="muted">{expanded ? "▾" : "▸"}</span>
                        </div>
                        <div className="inline wrap" data-no-expand="true" style={{ justifyContent: "flex-end" }}>
                          {targetName ? (
                            <>
                              <button
                                className="ghost"
                                onClick={() =>
                                  setNanomancyTargets((prev) => ({ ...prev, [effect.id]: "" }))
                                }
                              >
                                Untarget
                              </button>
                              <span className="muted">{targetName}</span>
                            </>
                          ) : null}
                          <button
                            className="ghost icon-only"
                            onClick={() => setNanomancyUseEffectId(effect.id)}
                            title={`Use ${effect.name}`}
                            aria-label={`Use ${effect.name}`}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path
                                d="M12 3v6M12 15v6M4.2 7.8l4.2 4.2M15.6 15.6l4.2 4.2M3 12h6M15 12h6M4.2 16.2 8.4 12M15.6 8.4 19.8 4.2"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                              />
                            </svg>
                          </button>
                          <button className="ghost danger" onClick={() => removeKnownNanomancyEffect(effect.id)}>
                            Remove
                          </button>
                        </div>
                      </div>
                      {expanded ? (
                        <div className="stack" style={{ marginTop: 10 }}>
                          <div className="grid two">
                            <div>
                              <label>Target Range Band</label>
                              <select aria-label="Target Range Band"
                                value={cfg.rangeBand}
                                onChange={(e) =>
                                  patchNanomancyConfig(effect, { rangeBand: e.target.value as RangeBand })
                                }
                              >
                                {RANGE_BANDS.map((band) => (
                                  <option key={band} value={band}>
                                    {band}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label>Actions Used</label>
                              <input aria-label="Actions Used"
                                type="number"
                                min={effect.actionMin}
                                max={effect.actionMax}
                                value={cfg.actionsUsed}
                                onChange={(e) =>
                                  patchNanomancyConfig(effect, {
                                    actionsUsed: Number(e.target.value || effect.actionMin),
                                  })
                                }
                              />
                            </div>
                            {effect.dc === "counter" ? (
                              <div>
                                <label>Counter DC</label>
                                <input aria-label="Counter DC"
                                  type="number"
                                  min={0}
                                  value={cfg.counterDc}
                                  onChange={(e) =>
                                    patchNanomancyConfig(effect, { counterDc: Number(e.target.value || 0) })
                                  }
                                />
                              </div>
                            ) : null}
                            <div>
                              <label>Target Token</label>
                              <input aria-label="Target Token"
                                value={nanomancyTargets[effect.id] ?? ""}
                                placeholder="No target selected"
                                onChange={(e) =>
                                  setNanomancyTargets((prev) => ({ ...prev, [effect.id]: e.target.value }))
                                }
                              />
                            </div>
                          </div>
                          <p className="muted">
                            Stress +{derived.stressCost}. Effective ND {derived.effectiveNd}.
                          </p>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

            {nanomancyRollResult ? <p className="muted">{nanomancyRollResult}</p> : null}
          </div>

          {nanomancyAddOpen ? (
            <Modal title="Add Nanomantic Effect" onClose={() => setNanomancyAddOpen(false)} titleAs="h3">
              <div className="stack">
                <div>
                  <label>Effect</label>
                  <select aria-label="Effect"
                    value={nanomancyAddEffectId}
                    onChange={(e) => setNanomancyAddEffectId(e.target.value)}
                  >
                    {availableNanomancyEffects.map((effect) => (
                      <option key={effect.id} value={effect.id}>
                        {effect.name} ({fieldLabel(effect.field)})
                      </option>
                    ))}
                  </select>
                </div>
                {nanomancyAddEffectId ? (
                  (() => {
                    const selected = NANOMANCY_EFFECTS.find((effect) => effect.id === nanomancyAddEffectId);
                    if (!selected) return null;
                    return (
                      <>
                        <p className="muted">{nanomancyEffectMeta(selected)}</p>
                        <p>{selected.summary}</p>
                      </>
                    );
                  })()
                ) : null}
                <div className="inline wrap">
                  <button
                    className="ghost"
                    onClick={() => addKnownNanomancyEffect(nanomancyAddEffectId)}
                    disabled={!nanomancyAddEffectId}
                  >
                    Add Effect
                  </button>
                </div>
              </div>
            </Modal>
          ) : null}
          {nanomancyUseEffectId ? (
            (() => {
              const effect = NANOMANCY_EFFECTS.find((entry) => entry.id === nanomancyUseEffectId);
              if (!effect) return null;
              const cfg = getNanomancyConfig(effect);
              const derived = deriveNanomancyStats(effect, cfg);
              const targetName = resolveNanomancyTarget(effect.id);
              return (
                <Modal title={<>Use {effect.name}</>} onClose={() => setNanomancyUseEffectId("")} titleAs="h3">
                  <div className="stack">
                    <p>{resolveNanomancyUseSummary(effect, derived.effectiveNd, derived.actions)}</p>
                    <p className="muted">
                      Using {effect.name} on {targetName || "no target"} at {cfg.rangeBand} range. DC {derived.dc}.
                    </p>
                    <p className="muted">
                      Range: effect {effect.range}; configured {cfg.rangeBand}; {targetName ? `target ${targetName}.` : "no target selected."}
                    </p>
                    <div className="inline wrap">
                      <button
                        className="ghost"
                        onClick={() => {
                          rollNanomancyEffect(effect.id);
                          setNanomancyUseEffectId("");
                        }}
                      >
                        Use
                      </button>
                      {targetName ? (
                        <button
                          className="ghost"
                          onClick={() => setNanomancyTargets((prev) => ({ ...prev, [effect.id]: "" }))}
                        >
                          Untarget
                        </button>
                      ) : null}
                    </div>
                  </div>
                </Modal>
              );
            })()
          ) : null}
        </>
      )}
    </div>
  );
}
