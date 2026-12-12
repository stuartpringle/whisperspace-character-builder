import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import type { HomebrewKind, ModuleDetails, ModuleSection, ModuleVersion, NpcList, UnpublishedModuleChanges } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { BESTIARY_PATH, MODULES_PATH } from "../app/paths";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { Modal } from "../ui/Modal";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { setLeaveGuard } from "../ui/leaveGuard";
import { useDragReorder } from "../ui/useDragReorder";
import { readCsrfCookie } from "../platform/characterApi";
import { withDisplayName } from "../bestiary/client";
import { shareNpcList } from "../bestiary/shareList";
import { ImageField } from "../catalog/ImageField";
import { HomebrewEditor } from "../catalog/HomebrewEditor";
import { useCatalogData } from "../catalog/useCatalogData";
import { addToModuleSection, memberKey, useModuleMembers, type ModuleMember } from "./moduleMembers";
import { AddContentDialog } from "./AddContentDialog";

const newSection = (n: number): ModuleSection => ({ id: Math.random().toString(36).slice(2, 10), title: `Section ${n}`, items: [] });
const numberOrUndefined = (v: string) => (v.trim() === "" ? undefined : Math.max(1, Math.round(Number(v)) || 1));
const SAVE_DELAY_MS = 800;
const names = (items: Array<{ name: string }>, max = 3) => `${items.slice(0, max).map((i) => i.name).join(", ")}${items.length > max ? ` and ${items.length - max} more` : ""}`;
const DRAG_TYPE = "application/x-ws-module-item";

/**
 * Your module, all in one page: rename it, share it, fill its sections (add existing NPCs and
 * homebrew, or make new ones in place; drag items between sections), see what's changed since the
 * latest version and publish. Edits save as you go.
 */
export function ModuleEditor({ app, list, onChanged }: { app: BuilderApp; list: NpcList; onChanged: () => Promise<void> | void }) {
  const { platformClient: client, navigate, homebrew } = app;
  const { members, loading, reload: reloadMembers } = useModuleMembers(client, list.id);
  const { editorSetup } = useCatalogData(app, homebrew.items);

  // ---- the draft, saved as you go -----------------------------------------------------------
  const [draft, setDraft] = useState<ModuleDetails>(() => list.module ?? { sections: [] });
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const savedJson = useRef(JSON.stringify(list.module ?? { sections: [] }));
  const [saveState, setSaveState] = useState<"saved" | "pending" | "saving" | "error">("saved");
  const [saveError, setSaveError] = useState("");
  const inFlight = useRef<Promise<boolean> | null>(null);
  const draftJson = JSON.stringify(draft);

  const [changes, setChanges] = useState<UnpublishedModuleChanges | null>(null);
  const refreshChanges = useCallback(async () => {
    const result = await client.getUnpublishedModuleChanges(list.id);
    if (result.ok) setChanges(result.data);
  }, [client, list.id]);
  useEffect(() => void refreshChanges(), [refreshChanges]);

  const saveNow = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) await inFlight.current;
    const json = JSON.stringify(draftRef.current);
    if (json === savedJson.current) {
      setSaveState("saved");
      return true;
    }
    setSaveState("saving");
    const run = (async () => {
      const result = await client.setListModule(list.id, JSON.parse(json) as ModuleDetails, readCsrfCookie());
      if (!result.ok) {
        setSaveError(result.error === "module_too_large" ? "This module is too large to save." : "Couldn't save the latest changes.");
        return false;
      }
      savedJson.current = json;
      return true;
    })();
    inFlight.current = run;
    const ok = await run;
    inFlight.current = null;
    if (!ok) {
      setSaveState("error");
      return false;
    }
    setSaveState(JSON.stringify(draftRef.current) === savedJson.current ? "saved" : "pending");
    void refreshChanges();
    void onChanged();
    return true;
  }, [client, list.id, onChanged, refreshChanges]);

  useEffect(() => {
    if (draftJson === savedJson.current) return;
    setSaveState((s) => (s === "saving" ? s : "pending"));
    const timer = window.setTimeout(() => void saveNow(), SAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [draftJson, saveNow]);
  // Leaving the page saves what's pending; a failed save asks first.
  useEffect(() => () => void (JSON.stringify(draftRef.current) !== savedJson.current && saveNow()), [saveNow]);
  useEffect(() => (saveState === "error" ? setLeaveGuard("Your latest module changes couldn't be saved. Leave anyway?") : undefined), [saveState]);
  useEffect(() => {
    if (saveState === "saved") return;
    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [saveState]);

  const set = (patch: Partial<ModuleDetails>) => setDraft((d) => ({ ...d, ...patch }));
  const setSection = (i: number, patch: Partial<ModuleSection>) => setDraft((d) => ({ ...d, sections: d.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const moveSection = (from: number, to: number) =>
    setDraft((d) => {
      const next = [...d.sections];
      const [s] = next.splice(from, 1);
      next.splice(Math.max(0, Math.min(next.length, to)), 0, s);
      return { ...d, sections: next };
    });
  const sectionDrag = useDragReorder(moveSection);

  // ---- versions --------------------------------------------------------------------------------
  const [versions, setVersions] = useState<ModuleVersion[]>([]);
  const [publishing, setPublishing] = useState(false);
  const loadVersions = useCallback(async () => {
    const result = await client.getModuleVersions(list.id);
    if (result.ok) setVersions(result.data.items);
  }, [client, list.id]);
  useEffect(() => void loadVersions(), [loadVersions]);
  const openPublish = async () => {
    if (await saveNow()) setPublishing(true);
  };

  // ---- name and sharing ------------------------------------------------------------------------
  const [name, setName] = useState(list.name);
  useEffect(() => setName(list.name), [list.name]);
  const rename = async () => {
    const next = name.trim();
    if (!next || next === list.name) return setName(list.name);
    const result = await client.updateNpcList(list.id, { name: next }, readCsrfCookie());
    if (!result.ok) {
      setName(list.name);
      return void alertDialog({ title: "Couldn't rename it", message: "Something went wrong." });
    }
    await onChanged();
  };
  const [note, setNote] = useState("");
  const share = async (on: boolean) => {
    const done = await shareNpcList(client, list, on);
    if (!done) return;
    setNote(done);
    await onChanged();
  };

  // ---- members ---------------------------------------------------------------------------------
  const byKey = useMemo(() => new Map(members.map((m) => [memberKey(m), m])), [members]);
  const placed = new Set(draft.sections.flatMap((s) => s.items.map(memberKey)));
  const unplaced = members.filter((m) => !placed.has(memberKey(m)));
  const privateMembers = members.filter((m) => !m.shared);
  const sectionOf = (key: string) => draft.sections.find((s) => s.items.some((it) => memberKey(it) === key))?.title ?? null;

  const makePublic = async () => {
    const ok = await confirmDialog({
      title: `Make ${privateMembers.length === 1 ? "it" : `these ${privateMembers.length}`} public?`,
      message: `${names(privateMembers, 6)} will be shared in the community (credited to your display name), so published versions include ${privateMembers.length === 1 ? "it" : "them"}.`,
      confirmLabel: "Make public",
    });
    if (!ok) return;
    const failed: string[] = [];
    for (const m of privateMembers) {
      const result = await withDisplayName<unknown>(async () => {
        if (m.type === "npc") {
          const got = await client.getNpc(m.id);
          if (!got.ok) return got;
          return client.updateNpc(m.id, got.data.record, { csrfToken: readCsrfCookie(), visibility: "public", ifUnmodifiedSince: got.data.record.updatedAt });
        }
        const got = await client.getHomebrew(m.id);
        if (!got.ok) return got;
        const { kind, entry, description } = got.data.item;
        return client.updateHomebrew(m.id, { kind, entry, description: description ?? null, visibility: "public" }, readCsrfCookie());
      }, "Shared content is credited to your display name.");
      if (!result.ok) failed.push(m.name);
    }
    await reloadMembers();
    void homebrew.reload();
    void refreshChanges();
    if (failed.length) await alertDialog({ title: "Some couldn't be made public", message: names(failed.map((n) => ({ name: n })), 6) });
  };

  const removeFromModule = async (m: ModuleMember) => {
    const ok = await confirmDialog({ title: `Take ${m.name} out of the module?`, message: "It stays in your bestiary or homebrew.", confirmLabel: "Take it out" });
    if (!ok) return;
    const result = m.type === "npc" ? await client.removeNpcFromList(list.id, m.id, readCsrfCookie()) : await client.removeHomebrewFromList(list.id, m.id, readCsrfCookie());
    if (!result.ok) return void alertDialog({ title: "Couldn't take it out", message: "Something went wrong." });
    setDraft((d) => ({ ...d, sections: d.sections.map((s) => ({ ...s, items: s.items.filter((it) => memberKey(it) !== memberKey(m)) })) }));
    await reloadMembers();
    void refreshChanges();
  };

  // ---- adding: existing content, or new in place ----------------------------------------------
  const [adding, setAdding] = useState<number | null>(null);
  const [creating, setCreating] = useState<{ kind: HomebrewKind; section: number } | null>(null);
  const addItems = async (section: number, items: Array<{ type: "npc" | "homebrew"; id: string }>): Promise<string | null> => {
    const target = draftRef.current.sections[section];
    const result = await addToModuleSection(client, list.id, target?.id ?? null, items, readCsrfCookie(), draftRef.current);
    if (!result.ok) return "Couldn't add them.";
    if (result.module) setDraft(result.module);
    await reloadMembers();
    void homebrew.reload();
    setAdding(null);
    return null;
  };
  const create = async (section: number, kind: "npc" | HomebrewKind) => {
    setAdding(null);
    if (kind !== "npc") return setCreating({ kind, section });
    // NPCs are made on the Bestiary's editor, which comes back here when done.
    if (!(await saveNow())) return;
    const sectionId = draftRef.current.sections[section]?.id;
    void navigate(`${BESTIARY_PATH}/new?module=${encodeURIComponent(list.id)}${sectionId ? `&section=${encodeURIComponent(sectionId)}` : ""}`);
  };

  // ---- dragging items between sections (and out to "Not in a section") ---------------------
  const [dragItem, setDragItem] = useState<{ key: string; from: number } | null>(null);
  const [dropOn, setDropOn] = useState<number | null>(null);
  const itemDragProps = (key: string, from: number) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData(DRAG_TYPE, key);
      setDragItem({ key, from });
    },
    onDragEnd: () => {
      setDragItem(null);
      setDropOn(null);
    },
  });
  const dropProps = (to: number) => ({
    onDragOver: (e: DragEvent) => {
      if (!dragItem) return;
      e.preventDefault();
      setDropOn(to);
    },
    onDragLeave: () => setDropOn((d) => (d === to ? null : d)),
    onDrop: (e: DragEvent) => {
      if (!dragItem) return;
      e.preventDefault();
      const { key, from } = dragItem;
      setDragItem(null);
      setDropOn(null);
      if (from === to) return;
      const item = byKey.get(key) ?? draftRef.current.sections[from]?.items.find((it) => memberKey(it) === key);
      if (!item) return;
      setDraft((d) => ({
        ...d,
        sections: d.sections.map((s, j) => {
          const without = j === from ? s.items.filter((it) => memberKey(it) !== key) : s.items;
          return j === to && !without.some((it) => memberKey(it) === key) ? { ...s, items: [...without, { type: item.type, id: item.id }] } : { ...s, items: without };
        }),
      }));
    },
  });

  const removeSection = async (i: number) => {
    const s = draft.sections[i];
    if ((s.items.length || s.notes) && !(await confirmDialog({ title: `Remove ${s.title}?`, message: `Its notes go${s.items.length ? `; its ${s.items.length} item(s) stay in the module, under "Not in a section"` : ""}.`, confirmLabel: "Remove section", danger: true }))) return;
    setDraft((d) => ({ ...d, sections: d.sections.filter((_, j) => j !== i) }));
  };
  const unmake = async () => {
    if (!(await confirmDialog({ title: `Turn ${list.name} back into a plain list?`, message: "Its cover, blurb and sections go. Its NPCs and homebrew stay in the list. Followers see the list as it is now instead of a version (versions are kept and come back if you make it a module again).", confirmLabel: "Make it a plain list", danger: true }))) return;
    savedJson.current = JSON.stringify(draftRef.current); // nothing left to autosave
    const result = await client.setListModule(list.id, null, readCsrfCookie());
    if (result.ok) {
      await onChanged();
      void navigate(MODULES_PATH);
    }
  };

  const memberChip = (m: ModuleMember | undefined, key: string, from: number, onRemove: () => void, removeLabel: string) => (
    <li key={key} className={`module-item${dragItem?.key === key ? " dragging" : ""}`} {...itemDragProps(key, from)}>
      <span className="drag-grip" aria-hidden="true">⠿</span>
      {m ? (
        <>
          <span className="tag-chip">{m.kindLabel}</span> {m.href ? <a href={m.href}>{m.name}</a> : m.name}
          {!m.shared ? <small className="balance-flag"> private</small> : null}
        </>
      ) : (
        <span className="muted">(no longer in the module)</span>
      )}
      <button type="button" className="ghost icon-button" aria-label={removeLabel} title={removeLabel} onClick={onRemove}>×</button>
    </li>
  );

  const latest = versions[0] ?? null;
  const nextNumber = (latest?.number ?? 0) + 1;
  const saveText = { saved: "All changes saved", pending: "Saving…", saving: "Saving…", error: saveError || "Not saved" }[saveState];
  const changeParts = changes
    ? [
        changes.changed.length && `${changes.changed.length} changed (${names(changes.changed)})`,
        changes.added.length && `${changes.added.length} added (${names(changes.added)})`,
        changes.removed.length && `${changes.removed.length} removed (${names(changes.removed)})`,
        changes.sectionsChanged && "details or sections edited",
      ].filter(Boolean)
    : [];

  return (
    <>
      <PageHeader
        title={
          <input className="module-title-input" value={name} maxLength={80} aria-label="Module name" onChange={(e) => setName(e.target.value)} onBlur={() => void rename()} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        }
        subtitle={
          <span className="inline wrap module-status">
            <span>{list.visibility === "public" ? "Public module" : "Private module (only you can see it)"}</span>
            <button type="button" className="link-button" onClick={() => void share(list.visibility !== "public")}>{list.visibility === "public" ? "Make private" : "Share publicly…"}</button>
            <span aria-live="polite" className={saveState === "error" ? "error" : "muted"}>· {saveText}</span>
            {saveState === "error" ? <button type="button" className="link-button" onClick={() => void saveNow()}>Retry</button> : null}
          </span>
        }
        actions={<button type="button" className={changes?.any || !latest ? "primary" : "ghost"} onClick={() => void openPublish()}>Publish v{nextNumber}…</button>}
      />
      {note ? <p className="notice">{note}</p> : null}

      <div className="module-publish-bar card-inset" aria-live="polite">
        <p>
          {!latest ? (
            <>Not published yet: followers see the module as it is now. Publish a version to give them something stable.</>
          ) : changes?.any ? (
            <>Since v{latest.label}: {changeParts.join(", ") || "changes"}.</>
          ) : (
            <span className="muted">Everything here is in v{latest.label}.</span>
          )}
        </p>
        {privateMembers.length ? (
          <p>
            <small className="balance-flag">{privateMembers.length} private</small> {names(privateMembers)} {privateMembers.length === 1 ? "is" : "are"} left out of published versions.{" "}
            <button type="button" className="link-button" onClick={() => void makePublic()}>Make {privateMembers.length === 1 ? "it" : "them"} public</button>
          </p>
        ) : null}
      </div>

      <Section
        title="Sections"
        description="Acts or scenes, in order: notes for the GM and what each uses. Drag items between sections, or sections to reorder."
      >
        {loading ? <p className="muted">Loading…</p> : null}
        {draft.sections.map((section, i) => (
          <div
            key={section.id}
            className={`module-section card-inset${sectionDrag.cardClass(i)}${dropOn === i ? " drop-target" : ""}`}
            {...sectionDrag.cardProps(i)}
            {...(dragItem ? dropProps(i) : {})}
          >
            <div className="inline wrap module-section-head" {...sectionDrag.handleProps(i)}>
              <span className="drag-grip" aria-hidden="true" title="Drag to reorder">⠿</span>
              <input className="module-section-title" value={section.title} maxLength={120} aria-label={`Section ${i + 1} title`} onChange={(e) => setSection(i, { title: e.target.value })} />
              <button type="button" className="ghost icon-button" aria-label={`Move ${section.title} up`} disabled={i === 0} onClick={() => moveSection(i, i - 1)}>↑</button>
              <button type="button" className="ghost icon-button" aria-label={`Move ${section.title} down`} disabled={i === draft.sections.length - 1} onClick={() => moveSection(i, i + 1)}>↓</button>
              <button type="button" className="ghost icon-button" aria-label={`Remove ${section.title}`} title="Remove section" onClick={() => void removeSection(i)}>🗑</button>
            </div>
            <textarea rows={3} maxLength={4000} value={section.notes ?? ""} placeholder="Notes for the GM: what happens, what to read out, where things are." aria-label={`${section.title} notes`} onChange={(e) => setSection(i, { notes: e.target.value || undefined })} />
            {section.items.length ? (
              <ul className="module-items">
                {section.items.map((it) =>
                  memberChip(byKey.get(memberKey(it)), memberKey(it), i, () => setSection(i, { items: section.items.filter((x) => memberKey(x) !== memberKey(it)) }), `Take ${byKey.get(memberKey(it))?.name ?? "it"} out of ${section.title}`)
                )}
              </ul>
            ) : null}
            <div>
              <button type="button" className="ghost" onClick={() => setAdding(i)}>+ Add NPCs, encounters, handouts…</button>
            </div>
          </div>
        ))}
        <button type="button" className="ghost" onClick={() => set({ sections: [...draft.sections, newSection(draft.sections.length + 1)] })}>+ New section</button>
        {unplaced.length ? (
          <div className={`module-unplaced card-inset${dropOn === -1 ? " drop-target" : ""}`} {...(dragItem ? dropProps(-1) : {})}>
            <p className="muted">Not in a section (still part of the module){draft.sections.length ? ": drag into a section" : ""}.</p>
            <ul className="module-items">{unplaced.map((m) => memberChip(m, memberKey(m), -1, () => void removeFromModule(m), `Take ${m.name} out of the module`))}</ul>
          </div>
        ) : null}
      </Section>

      <Section title="Details" description="What GMs see before following it.">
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
          <p className="muted">Not published yet.</p>
        )}
        <p><button type="button" className="ghost danger" onClick={() => void unmake()}>Turn back into a plain list…</button></p>
      </Section>

      {adding !== null && draft.sections[adding] ? (
        <AddContentDialog
          client={client}
          homebrew={homebrew.items}
          sectionTitle={draft.sections[adding].title}
          inSection={new Set(draft.sections[adding].items.map(memberKey))}
          sectionOf={sectionOf}
          onAdd={(items) => addItems(adding, items)}
          onCreate={(kind) => void create(adding, kind)}
          onClose={() => setAdding(null)}
        />
      ) : null}
      {creating ? (
        <HomebrewEditor
          {...editorSetup}
          start={{ kinds: [creating.kind], existing: null }}
          onSaved={(item) => {
            homebrew.upsert(item);
            const section = creating.section;
            setCreating(null);
            void addItems(section, [{ type: "homebrew", id: item.id }]);
          }}
          onClose={() => setCreating(null)}
        />
      ) : null}
      {publishing ? (
        <PublishDialog
          next={nextNumber}
          summary={!latest ? "The first version." : changes?.any ? `Since v${latest.label}: ${changeParts.join(", ")}.` : `Nothing has changed since v${latest.label}.`}
          skipped={privateMembers.length}
          onClose={() => setPublishing(false)}
          onPublish={async (label, changelog) => {
            const result = await client.publishModuleVersion(list.id, { ...(label ? { label } : {}), ...(changelog ? { changelog } : {}) }, readCsrfCookie());
            if (!result.ok) {
              return result.error === "module_empty"
                ? "Nothing in it others can see yet: make its NPCs and homebrew public first."
                : result.error === "module_too_large"
                  ? "This module is too large to publish (8 MB)."
                  : result.error === "too_many_versions"
                    ? "This module has as many versions as it can hold."
                    : result.error === "rate_limited"
                      ? "That's a lot of publishing: wait a minute and try again."
                      : "Couldn't publish it.";
            }
            setPublishing(false);
            await loadVersions();
            void refreshChanges();
            await onChanged();
            setNote(`Published v${result.data.version.label}. Followers will see it's out.${result.data.skipped ? ` ${result.data.skipped} private item(s) were left out.` : ""}`);
            return null;
          }}
        />
      ) : null}
    </>
  );
}

function PublishDialog({ next, summary, skipped, onClose, onPublish }: { next: number; summary: string; skipped: number; onClose: () => void; onPublish: (label: string, changelog: string) => Promise<string | null> }) {
  const [label, setLabel] = useState("");
  const [changelog, setChangelog] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal title={`Publish version ${next}`} onClose={onClose} closeDisabled={busy}>
      <form
        className="homebrew-fields"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(await onPublish(label.trim(), changelog.trim()));
          setBusy(false);
        }}
      >
        <p className="wide">{summary}{skipped ? ` ${skipped} private item(s) will be left out.` : ""}</p>
        <label className="homebrew-field">
          <span>Version</span>
          <input value={label} maxLength={40} placeholder={String(next)} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="homebrew-field wide">
          <span>What changed (for followers)</span>
          <textarea rows={4} maxLength={4000} value={changelog} data-autofocus placeholder={next === 1 ? "First release." : "New handout for act 2, the boss hits harder."} onChange={(e) => setChangelog(e.target.value)} />
        </label>
        <p className="muted wide">A snapshot of the module and everything in it that others can see, as it is now. Later edits don't change it.</p>
        {error ? <p className="error wide">{error}</p> : null}
        <div className="inline wide">
          <button type="submit" className="primary" disabled={busy}>{busy ? "Publishing…" : `Publish v${label.trim() || next}`}</button>
          <button type="button" className="ghost" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
