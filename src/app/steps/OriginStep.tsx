import { generateSciFiName } from "../../model/names";
import type { BuilderApp } from "../useBuilderApp";

/** Origin: name, background, motivation and starting credits. */
export function OriginStep({ app }: { app: BuilderApp }) {
  const {
    sheet,
    backgroundOptions,
    motivationOptions,
    conceptIntro,
    creditsIntro,
    rulesStatus,
    rulesError,
    backgroundPick,
    setBackgroundPick,
    motivationPick,
    setMotivationPick,
    diceBusy,
    updateSheet,
    applyBackground,
    rollBackground,
    applyMotivation,
    rollMotivation,
    rollStartingCredits,
  } = app;
  return (
    <div className="grid two">
      <div>
        <label>Name</label>
        <div className="inline name-input-row">
          <input
            aria-label="Name"
            value={sheet.name}
            onChange={(e) => updateSheet({ ...sheet, name: e.target.value })}
            placeholder="Nyx"
          />
          <button className="ghost" onClick={() => updateSheet({ ...sheet, name: generateSciFiName() })}>
            Generate
          </button>
        </div>
      </div>
      {/* The two intros come with the rules data; until then their space is held, so the fields
          below don't jump down when the text arrives. */}
      {conceptIntro ? (
        <p className="muted span-2">{conceptIntro}</p>
      ) : rulesStatus === "loading" ? (
        <p className="muted span-2 intro-placeholder intro-concept" aria-hidden="true" />
      ) : null}
      {creditsIntro ? (
        <p className="muted span-2">{creditsIntro}</p>
      ) : rulesStatus === "loading" ? (
        <p className="muted span-2 intro-placeholder intro-credits" aria-hidden="true" />
      ) : null}
      <div className="span-2">
        <label>Credits</label>
        <input aria-label="Credits"
          type="number"
          min={0}
          value={sheet.credits ?? 0}
          onChange={(e) =>
            updateSheet({
              ...sheet,
              credits: Math.max(0, Number(e.target.value) || 0),
            })
          }
        />
      </div>
      <div className="span-2 inline wrap">
        <button className="ghost" onClick={() => void rollStartingCredits()} disabled={diceBusy}>
          Generate Starting Money
        </button>
      </div>
      <h3 className="span-2">Motivation</h3>
      <div className="span-2">
        <label>Motivation</label>
        <input aria-label="Motivation"
          value={sheet.motivation ?? ""}
          onChange={(e) => updateSheet({ ...sheet, motivation: e.target.value })}
          placeholder="Keep the crew alive"
        />
      </div>
      <div className="span-2">
        <div className="inline">
          <div className="stack">
            <label>Pick Motivation</label>
            <select aria-label="Pick Motivation"
              value={motivationPick}
              onChange={(e) => {
                const value = e.target.value;
                setMotivationPick(value);
                applyMotivation(value);
              }}
              disabled={rulesStatus !== "ready"}
            >
              {motivationOptions.map((opt) => (
                <option key={opt.name} value={opt.name}>
                  {opt.name}
                </option>
              ))}
            </select>
          </div>
          <div className="stack">
            <label aria-hidden="true">&nbsp;</label>
            <button
              className="ghost"
              onClick={() => void rollMotivation()}
              disabled={rulesStatus !== "ready" || diceBusy}
            >
              Roll Motivation
            </button>
          </div>
        </div>
        {rulesStatus === "error" ? <p className="error">{rulesError}</p> : null}
      </div>
      <h3 className="span-2">Background</h3>
      <div className="span-2">
        <label>Background</label>
        <textarea aria-label="Background"
          value={sheet.background}
          onChange={(e) => updateSheet({ ...sheet, background: e.target.value })}
          placeholder="A few lines about their story."
        />
      </div>
      <div className="span-2">
        <div className="inline">
          <div className="stack">
            <label>Pick Background</label>
            <select aria-label="Pick Background"
              value={backgroundPick}
              onChange={(e) => {
                const value = e.target.value;
                setBackgroundPick(value);
                applyBackground(value);
              }}
              disabled={rulesStatus !== "ready"}
            >
              {backgroundOptions.map((opt) => (
                <option key={opt.name} value={opt.name}>
                  {opt.name}
                </option>
              ))}
            </select>
          </div>
          <div className="stack">
            <label aria-hidden="true">&nbsp;</label>
            <button
              className="ghost"
              onClick={() => void rollBackground()}
              disabled={rulesStatus !== "ready" || diceBusy}
            >
              Roll Background
            </button>
          </div>
        </div>
        {rulesStatus === "error" ? <p className="error">{rulesError}</p> : null}
      </div>
    </div>
  );
}
