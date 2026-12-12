import { useEffect, useMemo, useState } from "react";
import type { ModuleDetails, ModuleSection, ModuleVersion, NpcList } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { BESTIARY_PATH, MODULES_PATH } from "../app/paths";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { Modal } from "../ui/Modal";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { readCsrfCookie } from "../platform/characterApi";
import { ImageField } from "../catalog/ImageField";
import { memberKey, useModuleMembers, type ModuleMember } from "./moduleMembers";

const newSection = (n: number): ModuleSection => ({ id: Math.random().toString(36).slice(2, 10), title: `Section ${n}`, items: [] });
const numberOrUndefined = (v: string) => (v.trim() === "" ? undefined : Math.max(1, Math.round(Number(v)) || 1));

/** Your module: details, sections (which of the list's members each uses) and published versions. */
export function ModuleEditor({ app, list, onChanged }: { app: BuilderApp; list: NpcList; onChanged: () => Promise<void> | void }) {
  const { platformClient: client, navigate } = app;
  const { members, loading } = useModuleMembers(client, list.id);
  const [draft, setDraft] = useState<ModuleDetails>(() => list.module ?? { sections: [] });
  const [saved, setSaved] = useState(() => JSON.stringify(list.module ?? { sections: [] }));
  const dirty = JSON.stringify(draft) !== saved;
  const [busy, setBusy] = useState(false);
  const [versions, setVersions] = useState<ModuleVersion[]>([]);
  const [publishing, setPublishing] = useState(false);
  const loadVersions = async () => {
    const result = await client.getModuleVersions(list.id);
    if (result.ok) setVersions(result.data.items);
  };
  useEffect(() => void loadVersions(), [list.id]);

  const byKey = useMemo(() => new Map(members.map((m) => [memberKey(m), m])), [members]);
  const placed = new Set(draft.sections.flatMap((s) => s.items.map(memberKey)));
  const unplaced = members.filter((m) => !placed.has(memberKey(m)));
  const privateCount = members.filter((m) => !m.shared).length;

  const set = (patch: Partial<ModuleDetails>) => setDraft((d) => ({ ...d, ...patch }));
  const setSection = (i: number, patch: Partial<ModuleSection>) => set({ sections: draft.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const moveSection = (i: number, by: number) => {
    const next = [...draft.sections];
    const [s] = next.splice(i, 1);
    next.splice(Math.max(0, Math.min(next.length, i + by)), 0, s);
    set({ sections: next });
  };

  const save = async () => {
    setBusy(true);
    const result = await client.setListModule(list.id, draft, readCsrfCookie());
    setBusy(false);
    if (!result.ok) return void alertDialog({ title: "Couldn't save", message: result.error === "module_too_large" ? "This module is too large." : "Something went wrong saving it." });
    const next = result.data.list.module ?? { sections: [] };
    setDraft(next);
    setSaved(JSON.stringify(next));
    await onChanged();
  };
  const makePublic = async () => {
    const result = await client.updateNpcList(list.id, { visibility: "public" }, readCsrfCookie());
    if (!result.ok) {
      return void alertDialog({ title: "Couldn't make it public", message: result.error === "display_name_required" ? "Set a display name in Settings first: shared content is credited to it." : "Something went wrong." });
    }
    await onChanged();
  };
  const unmake = async () => {
    if (!(await confirmDialog({ title: `Turn ${list.name} back into a plain list?`, message: "Its cover, blurb and sections go. Its NPCs and homebrew stay in the list. Followers see the list as it is now instead of a version (versions are kept and come back if you make it a module again).", confirmLabel: "Make it a plain list", danger: true }))) return;
    const result = await client.setListModule(list.id, null, readCsrfCookie());
    if (result.ok) {
      await onChanged();
      void navigate(MODULES_PATH);
    }
  };

  const memberChip = (m: ModuleMember | undefined, key: string, onRemove: () => void) => (
    <li key={key} className="module-item">
      {m ? (
        <>
          <span className="tag-chip">{m.kindLabel}</span> {m.href ? <a href={m.href}>{m.name}</a> : m.name}
          {!m.shared ? <small className="balance-flag"> private: left out of versions</small> : null}
        </>
      ) : (
        <span className="muted">(no longer in the list)</span>
      )}
      <button type="button" className="ghost icon-button" aria-label={`Remove ${m?.name ?? "item"} from this section`} onClick={onRemove}>×</button>
    </li>
  );

  return (
    <>
      <PageHeader
        title={list.name}
        subtitle={`Module · ${list.visibility === "public" ? "public" : "private (only you can see it)"} · ${versions[0] ? `latest version ${versions[0].label}` : "not published yet"}`}
        actions={
          <div className="inline wrap">
            <button type="button" disabled={!dirty || busy} onClick={() => void save()}>{busy ? "Saving…" : dirty ? "Save" : "Saved"}</button>
            <button type="button" className="ghost" disabled={dirty} title={dirty ? "Save first" : undefined} onClick={() => setPublishing(true)}>Publish a version…</button>
          </div>
        }
      />
      {list.visibility !== "public" ? (
        <p className="notice">Only you can see this module. <button type="button" className="link-button" onClick={() => void makePublic()}>Make it public</button> so others can follow it.</p>
      ) : null}

      <Section title="Details">
        <div className="homebrew-fields">
          <div className="homebrew-field wide">
            <span>Cover</span>
            <ImageField value={draft.cover} onChange={(cover) => set({ cover })} client={client} />
          </div>
          <label className="homebrew-field wide">
            <span>Blurb</span>
            <textarea rows={4} maxLength={4000} value={draft.blurb ?? ""} placeholder="What it's about, for GMs deciding whether to run it." onChange={(e) => set({ blurb: e.target.value || undefined })} />
          </label>
          {(["tierMin", "tierMax", "playersMin", "playersMax"] as const).map((field) => (
            <label key={field} className="homebrew-field">
              <span>{{ tierMin: "Tier from", tierMax: "Tier to", playersMin: "Players from", playersMax: "Players to" }[field]}</span>
              <input type="number" min={1} max={field.startsWith("tier") ? 10 : 12} value={draft[field] ?? ""} onChange={(e) => set({ [field]: numberOrUndefined(e.target.value) })} />
            </label>
          ))}
        </div>
      </Section>

      <Section
        title="Sections"
        description="Acts or scenes, in order, each with notes for the GM and the NPCs, encounters, handouts and loot it uses."
        actions={<a href={`${BESTIARY_PATH}?list=${encodeURIComponent(list.id)}`}>Add or remove NPCs and homebrew</a>}
      >
        {loading ? <p className="muted">Loading…</p> : null}
        {draft.sections.map((section, i) => {
          const available = members.filter((m) => !section.items.some((it) => memberKey(it) === memberKey(m)));
          return (
            <div key={section.id} className="module-section card-inset">
              <div className="inline wrap">
                <input className="module-section-title" value={section.title} maxLength={120} aria-label={`Section ${i + 1} title`} onChange={(e) => setSection(i, { title: e.target.value })} />
                <button type="button" className="ghost icon-button" aria-label="Move up" disabled={i === 0} onClick={() => moveSection(i, -1)}>↑</button>
                <button type="button" className="ghost icon-button" aria-label="Move down" disabled={i === draft.sections.length - 1} onClick={() => moveSection(i, 1)}>↓</button>
                <button type="button" className="ghost danger" onClick={() => set({ sections: draft.sections.filter((_, j) => j !== i) })}>Remove section</button>
              </div>
              <textarea rows={3} maxLength={4000} value={section.notes ?? ""} placeholder="Notes for the GM: what happens, what to read out, where things are." aria-label={`Section ${i + 1} notes`} onChange={(e) => setSection(i, { notes: e.target.value || undefined })} />
              <ul className="module-items">{section.items.map((it) => memberChip(byKey.get(memberKey(it)), memberKey(it), () => setSection(i, { items: section.items.filter((x) => memberKey(x) !== memberKey(it)) })))}</ul>
              {available.length ? (
                <select
                  value=""
                  aria-label={`Add to section ${i + 1}`}
                  onChange={(e) => {
                    const m = byKey.get(e.target.value);
                    if (m) setSection(i, { items: [...section.items, { type: m.type, id: m.id }] });
                  }}
                >
                  <option value="">+ Add from the list…</option>
                  {[...new Set(available.map((m) => m.kindLabel.split(" · ")[0]))].map((group) => (
                    <optgroup key={group} label={group}>
                      {available.filter((m) => m.kindLabel.split(" · ")[0] === group).map((m) => <option key={memberKey(m)} value={memberKey(m)}>{m.name}{placed.has(memberKey(m)) ? " (in another section)" : ""}</option>)}
                    </optgroup>
                  ))}
                </select>
              ) : null}
            </div>
          );
        })}
        <button type="button" className="ghost" onClick={() => set({ sections: [...draft.sections, newSection(draft.sections.length + 1)] })}>+ Add a section</button>
        {unplaced.length ? (
          <p className="muted module-unplaced">Not in a section yet: {unplaced.map((m) => m.name).join(", ")}. They're still part of the module.</p>
        ) : null}
        {privateCount ? <p className="muted">{privateCount} private {privateCount === 1 ? "item is" : "items are"} left out of published versions until made public.</p> : null}
      </Section>

      <Section title="Versions" description="Followers stay on the version they picked and are told when a new one is out, with what changed.">
        {versions.length ? (
          <ul className="module-versions">
            {versions.map((v) => (
              <li key={v.id}>
                <strong>{v.label}</strong> <small className="muted">{new Date(v.createdAt).toLocaleDateString()}</small>
                {v.changelog ? <p>{v.changelog}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Not published yet. Until it is, followers see the module as it is now.</p>
        )}
        <p><button type="button" className="ghost danger" onClick={() => void unmake()}>Turn back into a plain list…</button></p>
      </Section>

      {publishing ? (
        <PublishDialog
          next={(versions[0]?.number ?? 0) + 1}
          onClose={() => setPublishing(false)}
          onPublish={async (label, changelog) => {
            const result = await client.publishModuleVersion(list.id, { ...(label ? { label } : {}), ...(changelog ? { changelog } : {}) }, readCsrfCookie());
            if (!result.ok) return result.error === "module_empty" ? "Nothing in it others can see yet: make its NPCs and homebrew public first." : result.error === "module_too_large" ? "This module is too large to publish (8 MB)." : "Couldn't publish it.";
            setPublishing(false);
            await loadVersions();
            await onChanged();
            await alertDialog({
              title: `Published version ${result.data.version.label}`,
              message: result.data.skipped ? `${result.data.skipped} private ${result.data.skipped === 1 ? "item was" : "items were"} left out. Make ${result.data.skipped === 1 ? "it" : "them"} public and publish again to include ${result.data.skipped === 1 ? "it" : "them"}.` : "Followers will see it's out.",
            });
            return null;
          }}
        />
      ) : null}
    </>
  );
}

function PublishDialog({ next, onClose, onPublish }: { next: number; onClose: () => void; onPublish: (label: string, changelog: string) => Promise<string | null> }) {
  const [label, setLabel] = useState("");
  const [changelog, setChangelog] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title="Publish a version" onClose={onClose} closeDisabled={busy}>
      <form
        className="homebrew-fields"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(await onPublish(label.trim(), changelog.trim()));
          setBusy(false);
        }}
      >
        <label className="homebrew-field">
          <span>Version</span>
          <input value={label} maxLength={40} placeholder={String(next)} data-autofocus onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="homebrew-field wide">
          <span>What changed</span>
          <textarea rows={4} maxLength={4000} value={changelog} placeholder={next === 1 ? "First release." : "New handout for act 2, the boss hits harder."} onChange={(e) => setChangelog(e.target.value)} />
        </label>
        <p className="muted wide">A snapshot of the module and everything in it that others can see, as it is now. Later edits don't change it.</p>
        {error ? <p className="error wide">{error}</p> : null}
        <div className="inline wide">
          <button type="submit" disabled={busy}>{busy ? "Publishing…" : "Publish"}</button>
          <button type="button" className="ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
