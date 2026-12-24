// A module's adventure structure: the GM's synopsis and background, hooks (ways in, each perhaps with
// a handout), its optional tools (clues and branching paths, clocks), clocks, and per section the
// leads on to other sections (clues are section blocks, SectionBlocks.tsx). Editors for the module
// editor and read-only views for others' modules; links come from the sdk's moduleFlow, so the
// builder and Owlbear agree on what leads where.
import {
  CLUES_WANTED,
  MODULE_CLOCK_SIZES,
  MODULE_TOOLS,
  MODULE_TOOL_LABEL,
  moduleHasTool,
  moduleTemplateLeftovers,
  newModuleId,
  type ModuleClock,
  type ModuleDetails,
  type ModuleFlow,
  type ModuleHook,
  type ModuleLead,
  type ModuleSection,
  type SectionLinks,
} from "@whisperspace/sdk/platform-client";
import { LoreText } from "../lore/LoreText";
import type { ModuleMember } from "./moduleMembers";

export { newModuleId };

const replaceAt = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
const without = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);
const orUndefined = <T,>(list: T[]) => (list.length ? list : undefined);
const titleOf = (sections: ModuleSection[], id?: string) => sections.find((s) => s.id === id)?.title ?? "";

// ---- editors ---------------------------------------------------------------------------------

/** Switch the module's optional tools on and off (switching off hides; nothing is deleted). */
export function ToolsEditor({ module, set }: { module: ModuleDetails; set: (patch: Partial<ModuleDetails>) => void }) {
  const tools = module.tools ?? [];
  return (
    <div className="module-tools">
      {MODULE_TOOLS.map((tool) => (
        <label key={tool} className="module-tool">
          <input type="checkbox" checked={tools.includes(tool)} onChange={(e) => set({ tools: e.target.checked ? MODULE_TOOLS.filter((t) => t === tool || tools.includes(t)) : tools.filter((t) => t !== tool) })} />
          <span>
            <strong>{MODULE_TOOL_LABEL[tool].name}</strong>
            <small className="muted"> {MODULE_TOOL_LABEL[tool].hint}</small>
          </span>
        </label>
      ))}
      <p className="muted story-hint">Switching one off hides it here and in Owlbear; nothing you wrote is deleted.</p>
    </div>
  );
}

/** Synopsis, background, hooks and (with the clocks tool) clocks: the module editor's Story section. */
export function StoryEditor({ module, set, handouts }: { module: ModuleDetails; set: (patch: Partial<ModuleDetails>) => void; handouts: ModuleMember[] }) {
  const place = !!module.place;
  const hooks = module.hooks ?? [];
  const clocks = module.clocks ?? [];
  const setHook = (i: number, patch: Partial<ModuleHook>) => set({ hooks: replaceAt(hooks, i, patch) });
  const setClock = (i: number, patch: Partial<ModuleClock>) => set({ clocks: replaceAt(clocks, i, patch) });
  return (
    <div className="homebrew-fields">
      <label className="homebrew-field wide">
        <span>{place ? "What's really going on" : "Synopsis"}</span>
        <textarea rows={4} maxLength={4000} value={module.synopsis ?? ""} placeholder={place ? "Who runs it, what they're hiding, what's about to go wrong." : "For the GM: what's really going on, and how it's likely to end."} onChange={(e) => set({ synopsis: e.target.value || undefined })} />
      </label>
      <label className="homebrew-field wide">
        <span>Background</span>
        <textarea rows={3} maxLength={4000} value={module.background ?? ""} placeholder={place ? "How it came to be like this." : "What happened before the players arrive."} onChange={(e) => set({ background: e.target.value || undefined })} />
      </label>

      <div className="homebrew-field wide">
        <span>{place ? "Trouble here" : "Hooks"}</span>
        <p className="muted story-hint">{place ? "Rumours and jobs: reasons for players to get involved. " : "Ways to get the players involved. "}Link a handout to show them with it.</p>
        {hooks.map((hook, i) => (
          <div key={hook.id} className="story-row">
            <textarea rows={2} maxLength={1000} value={hook.text} placeholder="A job posting on the station board…" aria-label={`Hook ${i + 1}`} onChange={(e) => setHook(i, { text: e.target.value })} />
            <select value={hook.handoutId ?? ""} aria-label={`Hook ${i + 1} handout`} onChange={(e) => setHook(i, { handoutId: e.target.value || undefined })}>
              <option value="">No handout</option>
              {handouts.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            <button type="button" className="ghost icon-button" aria-label={`Remove hook ${i + 1}`} title="Remove hook" onClick={() => set({ hooks: orUndefined(without(hooks, i)) })}>×</button>
          </div>
        ))}
        <div>
          <button type="button" className="ghost" onClick={() => set({ hooks: [...hooks, { id: newModuleId(), text: "" }] })}>+ Hook</button>
        </div>
      </div>

      {moduleHasTool(module, "clocks") ? <div className="homebrew-field wide">
        <span>Clocks</span>
        <p className="muted story-hint">Countdowns to trouble: the GM ticks them in Owlbear, and can show them to players. &ldquo;Every N rounds&rdquo; also ticks with the round counter.</p>
        {clocks.map((clock, i) => (
          <div key={clock.id} className="story-row story-clock">
            <input value={clock.name} maxLength={80} placeholder="Alarm" aria-label={`Clock ${i + 1} name`} onChange={(e) => setClock(i, { name: e.target.value })} />
            <select value={clock.size} aria-label={`${clock.name || "Clock"} segments`} onChange={(e) => setClock(i, { size: Number(e.target.value) })}>
              {[...new Set([...MODULE_CLOCK_SIZES, clock.size])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} segments</option>)}
            </select>
            <label className="inline story-every">
              Every
              <input type="number" min={1} max={100} value={clock.everyRounds ?? ""} placeholder="–" aria-label={`${clock.name || "Clock"}: tick every N rounds`} onChange={(e) => setClock(i, { everyRounds: e.target.value ? Math.max(1, Math.min(100, Math.round(Number(e.target.value)) || 1)) : undefined })} />
              rounds
            </label>
            <button type="button" className="ghost icon-button" aria-label={`Remove ${clock.name || "clock"}`} title="Remove clock" onClick={() => set({ clocks: orUndefined(without(clocks, i)) })}>×</button>
            <input className="story-wide" value={clock.whenFull ?? ""} maxLength={1000} placeholder="When it fills… (security arrives)" aria-label={`${clock.name || "Clock"}: when it fills`} onChange={(e) => setClock(i, { whenFull: e.target.value || undefined })} />
          </div>
        ))}
        <div>
          <button type="button" className="ghost" onClick={() => set({ clocks: [...clocks, { id: newModuleId(), name: "", size: 6 }] })}>+ Clock</button>
        </div>
      </div> : null}
    </div>
  );
}

/** A section's leads on to other sections (the paths tool). */
export function SectionLeadsEditor({ section, sections, onChange }: { section: ModuleSection; sections: ModuleSection[]; onChange: (patch: Partial<ModuleSection>) => void }) {
  const leads = section.leads ?? [];
  const others = sections.filter((s) => s.id !== section.id);
  const setLead = (i: number, patch: Partial<ModuleLead>) => onChange({ leads: replaceAt(leads, i, patch) });
  return (
    <div className="section-links">
      {leads.map((lead, i) => (
        <div key={i} className="story-row">
          <span className="tag-chip">Leads to</span>
          <select value={lead.to} aria-label={`${section.title} lead ${i + 1}`} onChange={(e) => setLead(i, { to: e.target.value })}>
            {others.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
          <input value={lead.if ?? ""} maxLength={200} placeholder="if… (optional)" aria-label={`${section.title} lead ${i + 1} condition`} onChange={(e) => setLead(i, { if: e.target.value || undefined })} />
          <button type="button" className="ghost icon-button" aria-label={`Remove ${section.title} lead ${i + 1}`} title="Remove lead" onClick={() => onChange({ leads: orUndefined(without(leads, i)) })}>×</button>
        </div>
      ))}
      {others.length ? <div><button type="button" className="ghost small" onClick={() => onChange({ leads: [...leads, { to: others[0].id }] })}>+ Leads to…</button></div> : null}
    </div>
  );
}

/** Warnings about the module's flow: sections play can't reach, conclusions with too few clues. */
export function FlowWarnings({ flow }: { flow: ModuleFlow }) {
  if (!flow.unreached.length && !flow.fewClues.length) return null;
  return (
    <div className="notice flow-warnings" role="status">
      {flow.unreached.length ? (
        <p>Nothing leads to {flow.unreached.map((s) => s.title).join(", ")}. Add a lead or a clue pointing there, or give the section before it no leads so play carries on in order.</p>
      ) : null}
      {flow.fewClues.map(({ section, count }) => (
        <p key={section.id}>
          Only {count} clue{count === 1 ? "" : "s"} point{count === 1 ? "s" : ""} to {section.title}. Players miss clues, so an important conclusion wants {CLUES_WANTED}.
        </p>
      ))}
    </div>
  );
}

/** Prompts from the module's starting structure that are still there (sdk moduleTemplateLeftovers). */
export function TemplateLeftovers({ module }: { module: Pick<ModuleDetails, "sections" | "hooks"> }) {
  const where = moduleTemplateLeftovers(module);
  if (!where.length) return null;
  return (
    <div className="notice flow-warnings" role="status">
      <p>Still the structure&apos;s prompts: {where.join(", ")}. Replace them with your own writing before you publish.</p>
    </div>
  );
}

/** Where play reaches a section from (the paths tool): shown under its title. */
export function WaysIn({ links }: { links?: SectionLinks }) {
  if (!links || (!links.leadsIn.length && !links.cluesIn.length)) return null;
  const from = [...new Set([...links.leadsIn.map((l) => l.from.title), ...links.cluesIn.map((c) => c.from.title)])];
  return (
    <p className="muted story-hint">
      Reached from {from.join(", ")}
      {links.cluesIn.length ? ` · ${links.cluesIn.length === 1 ? "1 clue points" : `${links.cluesIn.length} clues point`} here` : ""}
    </p>
  );
}

// ---- views (others' modules) -----------------------------------------------------------------

/** Synopsis, background, hooks and clocks, read-only. */
export function StoryView({ module, handoutLink }: { module: ModuleDetails; handoutLink: (id: string) => { name: string; href: string | null } | null }) {
  const hooks = module.hooks ?? [];
  const clocks = moduleHasTool(module, "clocks") ? module.clocks ?? [] : [];
  if (!module.synopsis && !module.background && !hooks.length && !clocks.length) return null;
  return (
    <div className="module-story">
      {module.synopsis ? <><h3>{module.place ? "What's really going on" : "Synopsis"}</h3><LoreText text={module.synopsis} className="module-notes" /></> : null}
      {module.background ? <><h3>Background</h3><LoreText text={module.background} className="module-notes" /></> : null}
      {hooks.length ? (
        <>
          <h3>{module.place ? "Trouble here" : "Hooks"}</h3>
          <ul>
            {hooks.map((h) => {
              const handout = h.handoutId ? handoutLink(h.handoutId) : null;
              return (
                <li key={h.id}>
                  <LoreText text={h.text} as="span" className="" />
                  {handout ? <> <span className="tag-chip">Handout</span> {handout.href ? <a href={handout.href}>{handout.name}</a> : handout.name}</> : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {clocks.length ? (
        <>
          <h3>Clocks</h3>
          <ul>
            {clocks.map((c) => (
              <li key={c.id}>
                <strong>{c.name}</strong> <span className="muted">({c.size} segments{c.everyRounds ? `, ticks every ${c.everyRounds} round${c.everyRounds === 1 ? "" : "s"}` : ""})</span>
                {c.whenFull ? <> When it fills: <LoreText text={c.whenFull} as="span" className="" /></> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** A section's leads, read-only (the paths tool). */
export function SectionLeadsView({ section, sections }: { section: ModuleSection; sections: ModuleSection[] }) {
  const leads = section.leads ?? [];
  return (
    <div className="section-links">
      {leads.length ? (
        <ul className="module-items">
          {leads.map((l, i) => (
            <li key={`${l.to}:${i}`} className="module-item"><span className="tag-chip">Leads to</span> {titleOf(sections, l.to)}{l.if ? <span className="muted"> if {l.if}</span> : null}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
