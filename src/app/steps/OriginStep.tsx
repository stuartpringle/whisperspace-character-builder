import { generateSciFiName } from "../../model/names";
import type { BuilderApp } from "../useBuilderApp";
import { NAME_MAX_LENGTH } from "../constants";
import { LoadError } from "../../ui/LoadError";
import { CharacterImages } from "./CharacterImages";

/** Origin: name, pictures, background, motivation and starting credits. */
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
    motivationPick,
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
            maxLength={NAME_MAX_LENGTH}
            value={sheet.name}
            onChange={(e) => updateSheet({ ...sheet, name: e.target.value })}
            placeholder="Nyx"
          />
          <button className="ghost" onClick={() => updateSheet({ ...sheet, name: generateSciFiName() })}>
            Generate
          </button>
        </div>
      </div>
      <div className="span-2">
        <label>Portrait and token</label>
        <CharacterImages app={app} />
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
      {/* New characters start with credits already rolled; Reroll rolls 1d12 again. */}
      <div className="span-2">
        <label htmlFor="origin-credits">Credits</label>
        <div className="inline name-input-row">
          <input id="origin-credits"
            aria-label="Credits"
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
          <button className="ghost" onClick={() => void rollStartingCredits()} disabled={diceBusy}>
            Reroll
          </button>
        </div>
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
              onChange={(e) => applyMotivation(e.target.value)}
              disabled={rulesStatus !== "ready"}
            >
              <option value="" disabled>
                {(sheet.motivation ?? "").trim() ? "Custom (your own words)" : "Choose…"}
              </option>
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
        {rulesStatus === "error" ? <LoadError message={rulesError || "Couldn't load the rules."} onRetry={app.retryRulesData} /> : null}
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
              onChange={(e) => applyBackground(e.target.value)}
              disabled={rulesStatus !== "ready"}
            >
              <option value="" disabled>
                {(sheet.background ?? "").trim() ? "Custom (your own words)" : "Choose…"}
              </option>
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
        {rulesStatus === "error" ? <LoadError message={rulesError || "Couldn't load the rules."} onRetry={app.retryRulesData} /> : null}
      </div>
    </div>
  );
}
