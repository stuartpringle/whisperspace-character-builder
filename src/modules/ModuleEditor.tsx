import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { MODULE_AI_NOTE_MAX, MODULE_AI_USE_LABEL, MODULE_MATURE_HINT, MODULE_MATURE_LABEL, MODULE_LENGTHS, MODULE_LENGTH_LABEL, MODULE_SECTIONS_MAX, blockText, missingLore, moduleFlow, moduleHasTool, moduleTexts, withoutModuleFile, withoutSectionPins, sectionMembers, withSectionMembers, withoutSectionMember, type HomebrewEntry, type HomebrewKind, type ModuleBlock, type ModuleDetails, type ModuleFile, type ModuleAiUse, type ModuleLength, type ModuleSection, type ModuleVersion, settingLore, withoutPlace, type ModulePlaceRef, type CommunityNpcList, type NpcList, type PlaceDetails, type UnpublishedModuleChanges } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { BESTIARY_PATH, MODULES_PATH, PLACES_PATH } from "../app/paths";
import { MerchantsEditor } from "../campaigns/CampaignMerchants";
import { partyCatalog } from "../campaigns/partyCatalog";
import { PlaceFields, PlacesUsed } from "../places/PlaceParts";
import { membersByKey, useOuterLore, useSetting, useSettingSources } from "../places/useSetting";
import { PageHeader } from "../ui/PageHeader";
import { Section } from "../ui/Section";
import { ModuleStylePanel } from "./print/StylePanel";
import { Modal } from "../ui/Modal";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { SaveBar } from "../ui/SaveBar";
import { PageTabs, useTabParam } from "../ui/PageTabs";
import { countChanges } from "../ui/countChanges";
import { useDragReorder } from "../ui/useDragReorder";
import { readCsrfCookie } from "../platform/characterApi";
import { describeNpcError, withDisplayName } from "../bestiary/client";
import { deleteNpcListConfirmed, shareNpcList, duplicateNpcList } from "../bestiary/shareList";
import { ImageField } from "../catalog/ImageField";
import { HomebrewEditor } from "../catalog/HomebrewEditor";
import { useCatalogData } from "../catalog/useCatalogData";
import { entryMember, fromHomebrew, memberEntry, memberKey, useModuleMembers, type ModuleMember } from "./moduleMembers";
import { AddContentDialog } from "./AddContentDialog";
import { FlowWarnings, TemplateLeftovers, SectionLeadsEditor, StoryEditor, ToolsEditor, WaysIn, newModuleId } from "./ModuleStory";
import { LoreEditor } from "../lore/LoreEditor";
import { SectionBlocksEditor } from "./SectionBlocks";
import { ModuleFilesEditor, useOpenModuleFile } from "./ModuleFiles";
import { PdfImporter, type PdfImportActions } from "./PdfImporter";
import { RunInCampaignDialog } from "./RunInCampaign";
import { Menu } from "../ui/Menu";
import { ModuleAccess } from "./ModuleAccess";
import { copyLink } from "../ui/copyLink";
import { useFlash } from "../ui/useFlash";
import { MoveButtons, moveItem } from "../ui/MoveButtons";
import { GuidelinesNote } from "../ui/guidelines";
import { useChangedSince, useGuardedClose } from "../ui/useGuardedClose";
import { addListMember, removeListMember } from "../bestiary/NpcLists";
import { useOfficialEntries } from "../catalog/officialEntries";
import { csvFilename, downloadText, parseCsv } from "../model/csv";
import { CsvProblemList, useCsvFile } from "../ui/csvImport";
import { contentsToCsv, isContentsCsvHeader, tableToContents } from "../bestiary/contentsCsv";
import { knownEntries } from "../bestiary/listContents";
import { isModuleCsvHeader, moduleToCsv, tableToModule } from "./moduleCsv";

const newSection = (n: number): ModuleSection => ({ id: newModuleId(), title: `Section ${n}`, blocks: [{ id: newModuleId(), type: "text", text: "" }] });
const numberOrUndefined = (v: string) => (v.trim() === "" ? undefined : Math.max(1, Math.round(Number(v)) || 1));
const names = (items: Array<{ name: string }>, max = 3) => `${items.slice(0, max).map((i) => i.name).join(", ")}${items.length > max ? ` and ${items.length - max} more` : ""}`;
const DRAG_TYPE = "application/x-ws-module-item";

/**
 * Your module, all in one page: rename it, share it, fill its sections (add existing NPCs and
 * homebrew, or make new ones in place; drag items between sections), see what's changed since the
 * latest version and publish. Changes (details, sections, name, what's in it) wait in the save bar
 * (N unsaved changes · Discard · Save changes); sharing and making content public are actions of their own.
 */
const rangeBackwards = (from?: number, to?: number) => from !== undefined && to !== undefined && from > to;

/** The editor's tabs: writing the module, its files, how it looks, and its details and versions. */
const MODULE_TABS = ["write", "files", "look", "details"] as const;

/** Edits your module, or your place (`places`: the ones it can be put inside). */
export function ModuleEditor({ app, list, places = [], onChanged }: { app: BuilderApp; list: NpcList; places?: Array<NpcList | CommunityNpcList>; onChanged: () => Promise<void> | void }) {
  const { platformClient: client, navigate, homebrew } = app;
  const officialEntries = useOfficialEntries(app);
  const { members, loading, reload: reloadMembers } = useModuleMembers(client, list.id, list.official, officialEntries);
  const { editorSetup } = useCatalogData(app, homebrew.items);

  // ---- the draft: module details and sections, name, and what's in it (saved with the save bar) ----
  const [savedModule, setSavedModule] = useState<ModuleDetails>(() => list.module ?? { sections: [] });
  const [draft, setDraft] = useState<ModuleDetails>(savedModule);
  const place = draft.place;
  const noun = place ? "place" : "module";
  const Noun = place ? "Place" : "Module";
  const base = place ? PLACES_PATH : MODULES_PATH;
  const setPlace = (patch: Partial<PlaceDetails>) => setDraft((d) => (d.place ? { ...d, place: { ...d.place, ...patch } } : d));
  // Where it's set: the places it uses, what they hold and what they're inside (a place: what it's inside).
  const { setting } = useSetting(client, draft.places);
  const sources = useSettingSources(setting, officialEntries);
  const outerLore = useOuterLore(client, list.id, true, !!place);
  const farLore = useMemo(() => [...settingLore(setting.places), ...outerLore], [setting, outerLore]);
  const catalog = useMemo(() => partyCatalog(app.shopGearData, homebrew.items), [app.shopGearData, homebrew.items]);
  const [copied, flashCopied] = useFlash();
  const [running, setRunning] = useState(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [name, setName] = useState(list.name);
  // Content added or taken out, not saved yet (adding to the module's list happens on Save).
  const [pendingAdd, setPendingAdd] = useState<ModuleMember[]>([]);
  const [pendingRemove, setPendingRemove] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tab, setTab] = useTabParam(MODULE_TABS);

  const [changes, setChanges] = useState<UnpublishedModuleChanges | null>(null);
  const refreshChanges = useCallback(async () => {
    const result = await client.getUnpublishedModuleChanges(list.id);
    if (result.ok) setChanges(result.data);
  }, [client, list.id]);
  useEffect(() => void refreshChanges(), [refreshChanges]);

  // What's in the module as you're editing it: what's saved, less what you took out, plus what you added.
  const shownMembers = useMemo(() => {
    const saved = members.filter((m) => !pendingRemove.has(memberKey(m)));
    const known = new Set(saved.map(memberKey));
    return [...saved, ...pendingAdd.filter((m) => !known.has(memberKey(m)))];
  }, [members, pendingAdd, pendingRemove]);
  const tracked = (module: ModuleDetails, moduleName: string, keys: string[]) => {
    const { sections, ...details } = module;
    return { ...details, name: moduleName.trim(), sections, members: [...keys].sort().map((id) => ({ id })) };
  };
  const changeCount = loading
    ? 0
    : countChanges(tracked(savedModule, list.name, members.map(memberKey)), tracked(draft, name, shownMembers.map(memberKey)));
  const dirty = changeCount > 0;

  const discard = () => {
    setDraft(savedModule);
    setName(list.name);
    setPendingAdd([]);
    setPendingRemove(new Set());
    setSaveError(null);
  };
  const save = async (): Promise<boolean> => {
    if (!dirty) return true;
    setSaving(true);
    setSaveError(null);
    const csrf = readCsrfCookie();
    const savedKeys = new Set(members.map(memberKey));
    const toAdd = pendingAdd.filter((m) => !savedKeys.has(memberKey(m)));
    const toRemove = members.filter((m) => pendingRemove.has(memberKey(m)));
    const npcIds = (ms: ModuleMember[]) => ms.filter((m) => m.type === "npc").map((m) => m.id);
    const results = await Promise.all([
      ...(npcIds(toAdd).length || npcIds(toRemove).length ? [client.changeNpcListMembers(list.id, { add: npcIds(toAdd), remove: npcIds(toRemove) }, csrf)] : []),
      ...toAdd.filter((m) => m.type !== "npc").map((m) => addListMember(client, list.id, { kind: m.type, id: m.id }, csrf)),
      ...toRemove.filter((m) => m.type !== "npc").map((m) => removeListMember(client, list.id, { kind: m.type, id: m.id }, csrf)),
    ]);
    const failedChange = results.find((r) => !r.ok);
    let problem = failedChange && !failedChange.ok ? `Couldn't change what's in the ${noun}.${failedChange.message ? ` ${failedChange.message}` : ""}` : null;
    const module = draftRef.current;
    if (!problem && JSON.stringify(module) !== JSON.stringify(savedModule)) {
      const result = await client.setListModule(list.id, module, csrf);
      if (result.ok) {
        // The API names the place it's inside.
        const saved = module.place ? { ...module, place: { ...module.place, parentName: result.data.list.module?.place?.parentName } } : module;
        setSavedModule(saved);
        setDraft((d) => (d === module ? saved : d));
      } else if (result.error === "invalid_place") problem = result.message ?? (place ? "It can't be inside that place." : "One of its places can't be used.");
      else problem = result.error === "module_too_large" ? `This ${noun} is too large to save.` : result.error === "ai_content" ? `${result.message ?? "It has content made with AI"} Change "AI content" under Details, or take that out.` : result.message ? `Couldn't save the module: ${result.message}` : "Couldn't save the module.";
    }
    if (!problem && name.trim() && name.trim() !== list.name) {
      const result = await client.updateNpcList(list.id, { name: name.trim() }, csrf);
      if (!result.ok) problem = result.message ? `Couldn't rename it: ${result.message}` : "Couldn't rename it.";
    }
    // The list (its official entries) and its NPCs and homebrew, before the pending changes clear.
    await Promise.all([reloadMembers(), onChanged()]);
    setPendingAdd([]);
    setPendingRemove(new Set());
    setSaving(false);
    setSaveError(problem);
    void refreshChanges();
    return !problem;
  };
  useEffect(() => setName((n) => (n.trim() === list.name ? list.name : n)), [list.name]);

  const set = (patch: Partial<ModuleDetails>) => setDraft((d) => ({ ...d, ...patch }));
  const setSection = (i: number, patch: Partial<ModuleSection>) => setDraft((d) => ({ ...d, sections: d.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const moveSection = (from: number, to: number) => setDraft((d) => ({ ...d, sections: moveItem(d.sections, from, to) }));
  const sectionDrag = useDragReorder(moveSection);
  const flow = useMemo(() => moduleFlow(draft), [draft]);
  const paths = moduleHasTool(draft, "paths");
  const files = draft.files ?? [];
  // Pictures our AI drew (the API marks them; players' versions are module files too): a module with any can't say it was made without AI.
  const aiDrawn = files.filter((f) => f.ai).map((f) => f.title || f.name);
  const openFile = useOpenModuleFile(client, list.id);

  // ---- versions --------------------------------------------------------------------------------
  const [versions, setVersions] = useState<ModuleVersion[]>([]);
  const [publishing, setPublishing] = useState(false);
  const loadVersions = useCallback(async () => {
    const result = await client.getModuleVersions(list.id);
    if (result.ok) setVersions(result.data.items);
  }, [client, list.id]);
  useEffect(() => void loadVersions(), [loadVersions]);
  const openPublish = () => setPublishing(true);

  // ---- sharing (an action of its own, not part of the save bar) -----------------------------
  const [note, setNote] = useState("");
  const share = async (on: boolean) => {
    const done = await shareNpcList(client, list, on);
    if (!done) return;
    setNote(done);
    await onChanged();
  };

  // ---- members ---------------------------------------------------------------------------------
  const byKey = useMemo(() => membersByKey(shownMembers, sources), [shownMembers, sources]);
  const placed = new Set(draft.sections.flatMap((s) => sectionMembers(s).map(memberKey)));
  const unplaced = shownMembers.filter((m) => !placed.has(memberKey(m)));
  const privateMembers = shownMembers.filter((m) => !m.shared);
  const sectionOf = (key: string) => draft.sections.find((s) => sectionMembers(s).some((it) => memberKey(it) === key))?.title ?? null;

  // ---- CSV: the writing (moduleCsv.ts) and what's in it (contentsCsv.ts), into the draft ----
  const exportWritingCsv = () => downloadText(csvFilename(`${name || list.name} module`), moduleToCsv(draftRef.current, [...byKey.values()].map(memberEntry)));
  const exportContentsCsv = () => downloadText(csvFilename(`${name || list.name} contents`), contentsToCsv(shownMembers.map(memberEntry)));
  /** Puts entries a CSV named into the module (waiting for Save, like Add content). */
  const addPending = (added: ModuleMember[]) => {
    const keys = new Set(added.map(memberKey));
    setPendingRemove((r) => new Set([...r].filter((k) => !keys.has(k))));
    setPendingAdd((p) => [...p.filter((m) => !keys.has(memberKey(m))), ...added]);
  };
  const importCsv = async (file: File) => {
    let table: string[][];
    try {
      table = parseCsv(await file.text());
    } catch (err) {
      return alertDialog({ title: "Couldn't read it", message: String((err as Error).message) });
    }
    const head = table[0] ?? [];
    const writing = isModuleCsvHeader(head);
    if (!writing && !isContentsCsvHeader(head)) {
      return alertDialog({ title: "Not a module spreadsheet", message: 'Its first row should name the columns: "Section" and "Part" for the writing, or "Type", "Name" and "Id" for what\'s in it. Export either from this menu to start from.' });
    }
    const have = shownMembers.map(memberEntry);
    const known = await knownEntries(client, officialEntries);
    const held = new Set(have.map(memberKey));
    if (writing) {
      const result = tableToModule(table, draftRef.current, have, known);
      const storyChanged = ["synopsis", "background", "hooks"].some((k) => JSON.stringify(result.module[k as keyof ModuleDetails]) !== JSON.stringify(draftRef.current[k as keyof ModuleDetails]));
      const parts = [
        result.added && `${result.added} new section${result.added === 1 ? "" : "s"}`,
        result.rewritten && `${result.rewritten} rewritten (same title as yours)`,
        result.newMembers.length && `${result.newMembers.length} more entr${result.newMembers.length === 1 ? "y" : "ies"} put in the ${noun}`,
        result.lore && `${result.lore} lore entr${result.lore === 1 ? "y" : "ies"} added or changed`,
        storyChanged && "the story (synopsis, background, hooks) as in the file",
      ].filter(Boolean);
      if (!parts.length) return alertDialog({ title: "Nothing to change", message: <><p>The file changes nothing here.</p><CsvProblemList items={result.problems} /></> });
      const ok = await confirmDialog({
        title: `Read ${file.name} into the ${noun}?`,
        message: (
          <>
            <p>{parts.join(", ")}. Sections and lore it doesn't name are left as they are. Nothing is saved until you save your changes.{result.problems.length ? " These rows are skipped:" : ""}</p>
            <CsvProblemList items={result.problems} />
          </>
        ),
        confirmLabel: "Read it in",
      });
      if (!ok) return;
      setDraft(result.module);
      addPending(result.newMembers.map((e) => entryMember(e, officialEntries)));
      return;
    }
    const result = tableToContents(table, [...have, ...known]);
    const toAdd = result.found.filter((e) => !held.has(memberKey(e)));
    if (!toAdd.length) return alertDialog({ title: "Nothing to add", message: <><p>{result.found.length ? "Everything it names that could be found is in it already." : "No rows named anything that could be found."}</p><CsvProblemList items={result.problems} /></> });
    const ok = await confirmDialog({
      title: `Add ${toAdd.length} to the ${noun}?`,
      message: (
        <>
          <p>{toAdd.map((e) => e.name).slice(0, 12).join(", ")}{toAdd.length > 12 ? ", …" : ""}. They wait in the save bar, like Add content.{result.problems.length ? " These rows are skipped:" : ""}</p>
          <CsvProblemList items={result.problems} />
        </>
      ),
      confirmLabel: `Add ${toAdd.length}`,
    });
    if (ok) addPending(toAdd.map((e) => entryMember(e, officialEntries)));
  };
  const csvFile = useCsvFile((file) => void importCsv(file));

  const duplicate = async () => {
    const copy = await duplicateNpcList(client, list);
    if (copy) void navigate(`${base}/${encodeURIComponent(copy.id)}`);
  };

  const shareMembers = async (visibility: "module" | "public") => {
    const ok = await confirmDialog({
      title: visibility === "public" ? `Make ${privateMembers.length === 1 ? "it" : `these ${privateMembers.length}`} public?` : `Share ${privateMembers.length === 1 ? "it" : `these ${privateMembers.length}`} in your modules only?`,
      message: (
        <>
          {visibility === "public"
            ? <>{names(privateMembers, 6)} will be shared in the community (credited to your display name), so published versions include {privateMembers.length === 1 ? "it" : "them"}.</>
            : <>{names(privateMembers, 6)} won't be in the community. GMs who have a shared module or place of yours that {privateMembers.length === 1 ? "it's" : "they're"} in get {privateMembers.length === 1 ? "it" : "them"} there, credited to your display name; anyone else following it is asked first, as it may be a spoiler.</>}
          <GuidelinesNote />
        </>
      ),
      confirmLabel: visibility === "public" ? "Make public" : "Share in modules only",
    });
    if (!ok) return;
    const failed: string[] = [];
    for (const m of privateMembers) {
      const result = await withDisplayName<unknown>(async () => {
        if (m.type === "npc") {
          const got = await client.getNpc(m.id);
          if (!got.ok) return got;
          return client.updateNpc(m.id, got.data.record, { csrfToken: readCsrfCookie(), visibility, ifUnmodifiedSince: got.data.record.updatedAt });
        }
        const got = await client.getHomebrew(m.id);
        if (!got.ok) return got;
        const { kind, entry, description } = got.data.item;
        return client.updateHomebrew(m.id, { kind, entry, description: description ?? null, visibility }, readCsrfCookie());
      }, "Shared content is credited to your display name.");
      if (!result.ok) failed.push(m.name);
    }
    await reloadMembers();
    setPendingAdd((prev) => prev.map((m) => (privateMembers.some((p) => memberKey(p) === memberKey(m)) && !failed.includes(m.name) ? { ...m, shared: true } : m)));
    void homebrew.reload();
    void refreshChanges();
    if (failed.length) await alertDialog({ title: "Some couldn't be shared", message: names(failed.map((n) => ({ name: n })), 6) });
  };

  const removeFromModule = (m: ModuleMember) => {
    const key = memberKey(m);
    setPendingAdd((prev) => prev.filter((x) => memberKey(x) !== key));
    if (members.some((x) => memberKey(x) === key)) setPendingRemove((prev) => new Set(prev).add(key));
    setDraft((d) => ({ ...d, sections: d.sections.map((s) => withoutSectionMember(s, key)) }));
  };

  // ---- adding: existing content, or new in place ----------------------------------------------
  const [adding, setAdding] = useState<number | null>(null);
  const [creating, setCreating] = useState<{ kind: HomebrewKind; section: number; entry?: Partial<HomebrewEntry> } | null>(null);
  const addItems = (section: number, picked: ModuleMember[]) => {
    // What a place has stays the place's: the section names it, the module's own list doesn't grow.
    const added = picked.filter((m) => !m.place);
    const keys = new Set(added.map(memberKey));
    setPendingRemove((prev) => new Set([...prev].filter((k) => !keys.has(k))));
    setPendingAdd((prev) => [...prev.filter((m) => !keys.has(memberKey(m))), ...added]);
    setDraft((d) => ({ ...d, sections: d.sections.map((s, j) => (j === section ? withSectionMembers(s, picked.map(({ type, id, place: from }) => ({ type, id, ...(from ? { place: from.id } : {}) }))) : s)) }));
    setAdding(null);
  };
  const create = async (section: number, kind: "npc" | HomebrewKind) => {
    setAdding(null);
    if (kind !== "npc") return setCreating({ kind, section });
    // NPCs are made on the Bestiary's editor, which puts the NPC in this section and comes back.
    if (dirty) {
      const ok = await confirmDialog({ title: `Save your ${changeCount} change${changeCount === 1 ? "" : "s"} first?`, message: "The NPC editor is another page.", confirmLabel: "Save and continue" });
      if (!ok || !(await save())) return;
    }
    const sectionId = draftRef.current.sections[section]?.id;
    void navigate(`${BESTIARY_PATH}/new?module=${encodeURIComponent(list.id)}${sectionId ? `&section=${encodeURIComponent(sectionId)}` : ""}`);
  };

  // ---- files, and importing from a PDF ---------------------------------------------------------
  const addFile = (file: ModuleFile) => setDraft((d) => ({ ...d, files: [...(d.files ?? []).filter((f) => f.id !== file.id), file] }));
  const [importing, setImporting] = useState<ModuleFile | null>(null);
  // Sections are found by id when the importer acts: one it just made may not be in this render's draft yet.
  const sectionIndex = (id: string) => draftRef.current.sections.findIndex((s) => s.id === id);
  const importActions: PdfImportActions = {
    sections: draft.sections,
    clues: paths,
    gear: { weapons: app.gearData?.weapons.weapons ?? [], armour: app.gearData?.armour.armor ?? [] },
    sectionsLeft: MODULE_SECTIONS_MAX - draft.sections.length,
    addSection: (section) =>
      setDraft((d) => {
        const next = { ...d, sections: [...d.sections, section] };
        draftRef.current = next;
        return next;
      }),
    addBlocks: (id, blocks: ModuleBlock[]) =>
      setDraft((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, blocks: [...s.blocks.filter((b) => !(b.type === "text" && !b.text.trim())), ...blocks] } : s)) })),
    addMembers: (id, added) => {
      const i = sectionIndex(id);
      if (i >= 0) addItems(i, added);
    },
    createHomebrew: (id, kind, entry) => {
      const i = sectionIndex(id);
      if (i >= 0) setCreating({ kind, section: i, entry });
    },
    addFile: (file, id) => {
      addFile(file);
      if (id) setDraft((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, blocks: [...s.blocks, { id: newModuleId(), type: "file" as const, fileId: file.id }] } : s)) }));
    },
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
      const block = from >= 0 ? draftRef.current.sections[from].blocks.find((b) => b.type === "member" && memberKey(b.member) === key) : undefined;
      const item = block?.type === "member" ? { ...block.member, place: block.place } : byKey.get(key);
      if (!item || (item.place && to < 0)) return;
      setDraft((d) => ({
        ...d,
        sections: d.sections.map((s, j) => {
          const without = j === from ? withoutSectionMember(s, key) : s;
          return j === to ? withSectionMembers(without, [{ type: item.type, id: item.id, ...(typeof item.place === "string" ? { place: item.place } : {}) }]) : without;
        }),
      }));
    },
  });

  const removeSection = async (i: number) => {
    const s = draft.sections[i];
    const linked = flow.links.get(s.id);
    const pointing = (linked?.leadsIn.length ?? 0) + (linked?.cluesIn.length ?? 0);
    const used = sectionMembers(s).length;
    const written = s.blocks.some((b) => blockText(b)?.trim());
    if ((used || written || pointing) && !(await confirmDialog({ title: `Remove ${s.title}?`, message: `Its notes, read-aloud text and clues go${used ? `; its ${used} item(s) stay in the ${noun}, under "Not in a section"` : ""}${pointing ? `; ${pointing} lead(s) and clue(s) pointing to it stop pointing there` : ""}.`, confirmLabel: "Remove section", danger: true }))) return;
    // Leads to it go; clues that pointed at it stay, pointing nowhere.
    setDraft((d) => ({
      ...withoutSectionPins(d, s.id),
      sections: d.sections
        .filter((_, j) => j !== i)
        .map((x) => ({
          ...x,
          leads: x.leads?.some((l) => l.to === s.id) ? x.leads.filter((l) => l.to !== s.id) : x.leads,
          blocks: x.blocks.some((b) => b.type === "clue" && b.to === s.id) ? x.blocks.map((b) => (b.type === "clue" && b.to === s.id ? { id: b.id, type: "clue" as const, text: b.text } : b)) : x.blocks,
        })),
    }));
  };
  const dropPlace = async (p: ModulePlaceRef) => {
    const used = draft.sections.reduce((n, s) => n + s.blocks.filter((b) => "place" in b && b.place === p.id).length, 0);
    if (used && !(await confirmDialog({ title: `Take ${p.name} out?`, message: `${used === 1 ? "The one thing" : `The ${used} things`} your sections use from it ${used === 1 ? "goes" : "go"} too. ${p.name} itself stays as it is.`, confirmLabel: "Take it out", danger: true }))) return;
    setDraft((d) => withoutPlace(d, p.id));
  };
  const [editingVersion, setEditingVersion] = useState<ModuleVersion | null>(null);
  const withdraw = async (v: ModuleVersion) => {
    const latest = versions.find((other) => other.id !== v.id);
    const ok = await confirmDialog({
      title: `Withdraw version ${v.label}?`,
      message: `It's deleted for good. Anyone on it moves to version ${latest?.label ?? "the latest"}, and pictures only it used are removed.`,
      confirmLabel: "Withdraw",
      danger: true,
    });
    if (!ok) return;
    const result = await client.withdrawModuleVersion(list.id, v.id, readCsrfCookie());
    if (!result.ok) {
      await alertDialog({ title: "Couldn't withdraw it", message: describeNpcError(result) });
      return;
    }
    setVersions(result.data.items);
    void refreshChanges();
  };

  const unmake = async () => {
    if (!(await confirmDialog({ title: `Turn ${list.name} back into a plain list?`, message: "Its cover, blurb, story and sections go. Its NPCs and homebrew stay in the list. Followers see the list as it is now instead of a version (versions are kept and come back if you make it a module again).", confirmLabel: "Make it a plain list", danger: true }))) return;
    const result = await client.setListModule(list.id, null, readCsrfCookie());
    if (result.ok) {
      await onChanged();
      void navigate(base);
    }
  };

  const remove = async () => {
    if (!(await deleteNpcListConfirmed(client, list))) return;
    await onChanged();
    void navigate(base);
  };

  const memberLabel = (m: ModuleMember | undefined) =>
    m ? (
      <>
        <span className="tag-chip">{m.kindLabel}</span> {m.href ? <a href={m.href}>{m.name}</a> : m.name}
        {m.place ? <small className="muted"> in {m.place.name}</small> : null}
        {!m.shared ? <small className="balance-flag"> private</small> : null}
      </>
    ) : (
      <span className="muted">(no longer in the {noun})</span>
    );
  // In a section: a block (its controls come from the block list); drag it to another section.
  const memberLine = (m: ModuleMember | undefined, key: string, from: number) => (
    <div className={`module-item${dragItem?.key === key ? " dragging" : ""}`} {...itemDragProps(key, from)} title="Drag to another section">
      <span className="drag-grip" aria-hidden="true">⠿</span>
      {memberLabel(m)}
    </div>
  );
  const memberChip = (m: ModuleMember, key: string, onRemove: () => void, removeLabel: string) => (
    <li key={key} className={`module-item${dragItem?.key === key ? " dragging" : ""}`} {...itemDragProps(key, -1)}>
      <span className="drag-grip" aria-hidden="true">⠿</span>
      {memberLabel(m)}
      <button type="button" className="ghost icon-button" aria-label={removeLabel} title={removeLabel} onClick={onRemove}>×</button>
    </li>
  );

  const latest = versions[0] ?? null;
  const nextNumber = (latest?.number ?? 0) + 1;
  const changeParts = changes
    ? [
        changes.changed.length && `${changes.changed.length} changed (${names(changes.changed)})`,
        changes.added.length && `${changes.added.length} added (${names(changes.added)})`,
        changes.removed.length && `${changes.removed.length} removed (${names(changes.removed)})`,
        changes.sectionsChanged && "details or sections edited",
      ].filter(Boolean)
    : [];

  const tabs = [
    { id: "write" as const, label: "Write", note: draft.sections.length ? `${draft.sections.length} section${draft.sections.length === 1 ? "" : "s"}` : undefined },
    { id: "files" as const, label: "Files", note: files.length ? String(files.length) : undefined },
    { id: "look" as const, label: "Look" },
    { id: "details" as const, label: "Details & versions" },
  ];

  return (
    <>
      <PageHeader
        title={
          <input className="module-title-input" value={name} maxLength={80} aria-label={`${Noun} name`} onChange={(e) => setName(e.target.value)} />
        }
        subtitle={
          <span className="inline wrap module-status">
            <span>{list.visibility === "public" ? `Public ${noun}` : `Private ${noun} (only you can see it)`}</span>
            <button type="button" className="link-button" onClick={() => void share(list.visibility !== "public")}>{list.visibility === "public" ? "Make private" : "Share publicly…"}</button>
          </span>
        }
        actions={
          <>
            {copied ? <span className="muted" role="status">Link copied</span> : null}
            <a className="button ghost" href={`${base}/${encodeURIComponent(list.id)}/print`} target="_blank" rel="noopener" title={dirty ? "Exports it as saved" : undefined}>Export (PDF, Markdown)</a>
            <Menu
              label="⋯"
              ariaLabel={`More for ${list.name}`}
              buttonClassName="ghost icon-button"
              align="end"
              items={[
                { label: "Copy link", hint: list.visibility === "public" ? "Anyone can open it" : "Private: only you can open it", onSelect: () => void copyLink(`${window.location.origin}${base}/${encodeURIComponent(list.id)}`, `Link to this ${noun}`).then((ok) => ok && flashCopied()) },
                { label: place ? "Preview as players see it" : "Preview as followers see it", hint: dirty ? "Shows what's saved" : undefined, onSelect: () => void navigate(`${base}/${encodeURIComponent(list.id)}/preview`) },
                !place && { label: "Run in a campaign…", hint: "Track the sections played and clues found", onSelect: () => setRunning(true) },
                { label: `Duplicate ${noun}`, hint: dirty ? "A private copy of what's saved" : "A private copy to start another from", onSelect: () => void duplicate() },
                { heading: "Spreadsheet (CSV)" },
                { label: "Export the writing", hint: "Story and sections, one row per part (unsaved changes too)", onSelect: exportWritingCsv },
                { label: "Export what's in it", hint: "NPCs, homebrew and rules entries, one row each", disabled: !shownMembers.length, onSelect: exportContentsCsv },
                { label: "Import…", hint: "Either kind: sections are added or rewritten, entries added (then Save)", onSelect: csvFile.open },
              ]}
            />
            {csvFile.input}
            <button type="button" className={changes?.any || !latest ? "primary" : "ghost"} onClick={openPublish}>Publish v{nextNumber}…</button>
          </>
        }
      />
      {note ? <p className="notice">{note}</p> : null}

      <div className="module-publish-bar card-inset" aria-live="polite">
        <p>
          {!latest ? (
            <>Not published yet: followers see the {noun} as it is now. Publish a version to give them something stable.</>
          ) : changes?.any ? (
            <>Since v{latest.label}: {changeParts.join(", ") || "changes"}.</>
          ) : (
            <span className="muted">Everything saved is in v{latest.label}.</span>
          )}
          {dirty ? <span className="muted"> (Not counting your {changeCount} unsaved change{changeCount === 1 ? "" : "s"}.)</span> : null}
        </p>
        {privateMembers.length ? (
          <p>
            <small className="balance-flag">{privateMembers.length} private</small> {names(privateMembers)} {privateMembers.length === 1 ? "is" : "are"} left out of published versions.{" "}
            <button type="button" className="link-button" title="Kept out of the community: only GMs with your modules and places have them" onClick={() => void shareMembers("module")}>Share in modules only</button>
            {" or "}
            <button type="button" className="link-button" onClick={() => void shareMembers("public")}>make {privateMembers.length === 1 ? "it" : "them"} public</button>
          </p>
        ) : null}
      </div>

      <PageTabs label={`${Noun} editor`} tabs={tabs} active={tab} onChange={setTab} />

      <div role="tabpanel" hidden={tab !== "write"}>
        {place ? (
          <Section title="For players" description="What anyone may read: what visitors see and what everybody knows.">
            <textarea rows={5} maxLength={4000} value={place.about ?? ""} aria-label="For players" placeholder="A ring station past its best. Nobody asks what's in the crates." onChange={(e) => setPlace({ about: e.target.value || undefined })} />
          </Section>
        ) : null}

        <Section title={place ? "For the GM" : "Story"} description={place ? "Kept off the page until someone asks for the GM content." : `For the GM: what's going on and ways to draw the players in${moduleHasTool(draft, "clocks") ? ", and clocks counting down to trouble" : ""}.`}>
          <StoryEditor module={draft} set={set} handouts={shownMembers.filter((m) => m.kind === "handout")} />
        </Section>

        <Section title="Lore" description={`People, places, things and rumours: write each once and link to it from anywhere in the ${noun}.${place ? "" : " A campaign that runs the module has them too."}`}>
          <LoreEditor
            lore={draft.lore ?? []}
            missing={missingLore(moduleTexts(draft), [...(draft.lore ?? []), ...farLore])}
            onChange={(lore) => set({ lore: lore.length ? lore : undefined })}
            shown={place ? { label: "Players may read it", hint: "Shown on the place's page to anyone" } : { label: "Players know it", hint: "Players may read it from the start of a campaign that runs this module" }}
            placeholder="Who or what it is. For the GM, unless players know it."
            where={place ? "any text here" : "the story, sections, clues, clocks and other lore"}
          />
        </Section>

        {place ? null : (
          <Section title="Places" description="Where it's set. Its sections can use their NPCs, maps, shops and tables, and links find their lore. Nothing is copied: they stay their author's.">
            <PlacesUsed used={draft.places ?? []} choices={places} onAdd={(p) => set({ places: [...(draft.places ?? []), p] })} onRemove={(p) => void dropPlace(p)} navigate={navigate} />
          </Section>
        )}

        {place ? (
          <Section title="Merchants" description="Shops here. Ticked Shown: anyone may read the name, notes and prices.">
            <MerchantsEditor merchants={place.merchants ?? []} catalog={catalog} onChange={(merchants) => setPlace({ merchants: merchants.length ? merchants : undefined })} />
          </Section>
        ) : null}

        <Section
          title="Sections"
          description={`${place ? "Districts, decks or rooms" : "Acts or scenes"}, in order. Each is a list of blocks: text to read out, notes for the GM, the NPCs, encounters, handouts and tables it uses${paths ? ", clues found there; then where play can go next (a section with no leads carries on to the next)" : ""}. Drag content between sections, or sections to reorder.`}
        >
          {loading ? <p className="muted">Loading…</p> : null}
          {paths ? <FlowWarnings flow={flow} /> : null}
          <TemplateLeftovers module={draft} />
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
                <MoveButtons label={section.title} index={i} count={draft.sections.length} onMove={(to) => moveSection(i, to)} />
                <button type="button" className="ghost icon-button" aria-label={`Remove ${section.title}`} title="Remove section" onClick={() => void removeSection(i)}>🗑</button>
              </div>
              {paths ? <WaysIn links={flow.links.get(section.id)} /> : null}
              <SectionBlocksEditor
                section={section}
                sections={draft.sections}
                paths={paths}
                onChange={(blocks) => setSection(i, { blocks })}
                member={(ref) => memberLine(byKey.get(memberKey(ref)), memberKey(ref), i)}
                onAddContent={() => setAdding(i)}
                source={{ module: draft, setting: setting.places }}
                onOpenFile={(f, from) => void openFile(f, from)}
              />
              {paths ? <SectionLeadsEditor section={section} sections={draft.sections} onChange={(patch) => setSection(i, patch)} /> : null}
            </div>
          ))}
          <button type="button" className="ghost" disabled={draft.sections.length >= MODULE_SECTIONS_MAX} onClick={() => set({ sections: [...draft.sections, newSection(draft.sections.length + 1)] })}>+ New section</button>
          {draft.sections.length >= MODULE_SECTIONS_MAX ? <span className="muted">A {noun} has up to {MODULE_SECTIONS_MAX} sections.</span> : null}
          {unplaced.length ? (
            <div className={`module-unplaced card-inset${dropOn === -1 ? " drop-target" : ""}`} {...(dragItem ? dropProps(-1) : {})}>
              <p className="muted">Not in a section (still part of the {noun}){draft.sections.length ? ": drag into a section" : ""}.</p>
              <ul className="module-items">{unplaced.map((m) => memberChip(m, memberKey(m), () => removeFromModule(m), `Take ${m.name} out of the ${noun}`))}</ul>
            </div>
          ) : null}
        </Section>
      </div>

      <div role="tabpanel" hidden={tab !== "files"}>
        <Section title="Files" description={place ? "Maps and pictures. A map with a players' version shows that version to anyone; the rest is GM content." : "The module's PDF, maps and pictures. Maps go into Owlbear scenes at their grid size; GMs who follow the module can open the rest."}>
          <ModuleFilesEditor
            client={client}
            listId={list.id}
            isAdmin={!!app.user?.isAdmin}
            files={files}
            onAdd={addFile}
            onImport={setImporting}
            sections={draft.sections}
            mapKey={moduleHasTool(draft, "mapkey")}
            onChange={(id, patch) => setDraft((d) => ({ ...d, files: (d.files ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)) }))}
            onRemove={(id) => setDraft((d) => withoutModuleFile(d, id))}
          />
        </Section>
      </div>

      <div role="tabpanel" hidden={tab !== "look"}>
        <Section title="Print style" description="How it looks printed or saved as a PDF: fonts, sizes and colours for each kind of text. The preview shows a sample.">
          <ModuleStylePanel client={client} listId={list.id} style={draft.style} files={files} onChange={(style) => set({ style })} />
        </Section>
      </div>

      <div role="tabpanel" hidden={tab !== "details"}>
        <Section title="Details" description={place ? "What it is, where it is, and its card." : "What GMs see before following it."}>
          <div className="homebrew-fields">
            {place ? <PlaceFields place={place} saved={savedModule.place} places={places} self={list.id} set={setPlace} /> : null}
            <div className="homebrew-field wide">
              <span>Cover</span>
              <ImageField value={draft.cover} onChange={(cover) => set({ cover })} client={client} />
            </div>
            <label className="homebrew-field wide">
              <span>Blurb</span>
              <textarea rows={4} maxLength={4000} value={draft.blurb ?? ""} placeholder={place ? "One or two lines for its card." : "What it's about, for GMs deciding whether to run it."} onChange={(e) => set({ blurb: e.target.value || undefined })} />
            </label>
            {place ? null : <label className="homebrew-field">
              <span>Length</span>
              <select value={draft.length ?? ""} onChange={(e) => set({ length: (e.target.value || undefined) as ModuleLength | undefined })}>
                <option value="">Not given</option>
                {MODULE_LENGTHS.map((l) => <option key={l} value={l}>{MODULE_LENGTH_LABEL[l]}</option>)}
              </select>
            </label>}
            <label className="homebrew-field">
              <span>AI content</span>
              <select value={draft.aiUse ?? ""} onChange={(e) => set({ aiUse: (e.target.value || undefined) as ModuleAiUse | undefined })}>
                <option value="">Not said</option>
                <option value="none" disabled={aiDrawn.length > 0 && draft.aiUse !== "none"}>{MODULE_AI_USE_LABEL.none}</option>
                <option value="some">{MODULE_AI_USE_LABEL.some}</option>
              </select>
            </label>
            {draft.aiUse === "some" ? (
              <label className="homebrew-field wide">
                <span>What AI was used for</span>
                <input
                  value={draft.aiNote ?? ""}
                  maxLength={MODULE_AI_NOTE_MAX}
                  placeholder="e.g. Two battle maps are AI-generated"
                  onChange={(e) => set({ aiNote: e.target.value || undefined })}
                />
              </label>
            ) : null}
            <p className="muted homebrew-field wide">
              {draft.aiUse === "none" && aiDrawn.length
                ? `It has pictures drawn with AI (${aiDrawn.join(", ")}): it can't be saved as "Made without AI" while they're in it.`
                : <>Shown on its card, with your note beside it; GMs can look for {noun}s made without AI. Maps drawn with the AI map tool, and NPCs and homebrew made with AI, count as AI content. See the <a href="https://whisperspace.com/ai-policy" target="_blank" rel="noopener">AI use policy</a>.</>}
            </p>
            <label className="homebrew-field">
              <span>Mature content</span>
              <select value={draft.mature ? "yes" : ""} onChange={(e) => set({ mature: e.target.value === "yes" || undefined })}>
                <option value="">No</option>
                <option value="yes">{MODULE_MATURE_LABEL}</option>
              </select>
            </label>
            <p className="muted homebrew-field wide">
              {MODULE_MATURE_HINT} Mature {noun}s say so on their card and the first page of the export, and GMs can hide them when browsing.
            </p>
            {/* Tiers are the enemies' (NPC tiers 0–5): characters have none. */}
            {(place ? [] : (["tierMin", "tierMax", "playersMin", "playersMax"] as const)).map((field) => (
              <label key={field} className="homebrew-field">
                <span>{{ tierMin: "Enemy tier from", tierMax: "Enemy tier to", playersMin: "Players from", playersMax: "Players to" }[field]}</span>
                <input type="number" min={field.startsWith("tier") ? 0 : 1} max={field.startsWith("tier") ? 5 : 12} value={draft[field] ?? ""} onChange={(e) => set({ [field]: numberOrUndefined(e.target.value) })} />
              </label>
            ))}
            {rangeBackwards(draft.tierMin, draft.tierMax) || rangeBackwards(draft.playersMin, draft.playersMax) ? (
              <p className="muted homebrew-field wide">A &ldquo;from&rdquo; is above its &ldquo;to&rdquo;: they&apos;ll be swapped when you save.</p>
            ) : null}
          </div>
        </Section>

        <Section title="Tools" description="Optional parts, for when you want them.">
          <ToolsEditor module={draft} set={set} />
        </Section>

        {app.user?.isAdmin && !place ? <ModuleAccess client={client} list={list} sections={savedModule.sections} length={savedModule.length} navigate={app.navigate} /> : null}

        <Section title="Versions" description="Followers get each new one with what you say changed, unless they chose to stay on the one they have.">
          {versions.length ? (
            <ul className="module-versions">
              {versions.map((v) => (
                <li key={v.id}>
                  <strong>{v.label}</strong> <small className="muted">{new Date(v.createdAt).toLocaleDateString()}</small>{" "}
                  <button type="button" className="ghost small" onClick={() => setEditingVersion(v)}>Edit…</button>{" "}
                  {versions.length > 1 ? <button type="button" className="ghost small danger" onClick={() => void withdraw(v)}>Withdraw…</button> : <small className="muted">The only version can't be withdrawn: publish a newer one first, or make the {noun} private.</small>}
                  {v.changelog ? <p>{v.changelog}</p> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Not published yet.</p>
          )}
          <p className="inline wrap">
            <button type="button" className="ghost danger" onClick={() => void unmake()}>Turn back into a plain list…</button>
            <button type="button" className="ghost danger" onClick={() => void remove()}>Delete {noun}…</button>
          </p>
        </Section>
      </div>

      {running ? <RunInCampaignDialog app={app} listId={list.id} name={list.name} onClose={() => setRunning(false)} /> : null}
      {editingVersion ? (
        <VersionDialog
          version={editingVersion}
          onClose={() => setEditingVersion(null)}
          onSave={async (label, changelog) => {
            const result = await client.updateModuleVersion(list.id, editingVersion.id, { label, changelog: changelog || null }, readCsrfCookie());
            if (!result.ok) return describeNpcError(result);
            setVersions(result.data.items);
            setEditingVersion(null);
            return null;
          }}
        />
      ) : null}
      {adding !== null && draft.sections[adding] ? (
        <AddContentDialog
          client={client}
          homebrew={homebrew.items}
          officialEntries={officialEntries}
          sectionTitle={draft.sections[adding].title}
          inSection={new Set(sectionMembers(draft.sections[adding]).map(memberKey))}
          places={sources}
          sectionOf={sectionOf}
          onAdd={(added) => addItems(adding, added)}
          onCreate={(kind) => void create(adding, kind)}
          onClose={() => setAdding(null)}
        />
      ) : null}
      {creating ? (
        <HomebrewEditor
          {...editorSetup}
          start={{ kinds: [creating.kind], existing: null, template: creating.entry ? { kind: creating.kind, entry: creating.entry } : null }}
          onSaved={(item) => {
            homebrew.upsert(item);
            const section = creating.section;
            setCreating(null);
            addItems(section, [fromHomebrew(item)]);
          }}
          onClose={() => setCreating(null)}
        />
      ) : null}
      {importing ? <PdfImporter client={client} listId={list.id} file={importing} actions={importActions} onClose={() => setImporting(null)} /> : null}
      <SaveBar count={changeCount} saving={saving} error={saveError} onSave={() => void save()} onDiscard={discard} leaveMessage={`Discard your unsaved changes to this ${noun}?`} />
      {publishing ? (
        <PublishDialog
          next={nextNumber}
          summary={!latest ? "The first version." : changes?.any ? `Since v${latest.label}: ${changeParts.join(", ")}.` : `Nothing has changed since v${latest.label}.`}
          skipped={privateMembers.length}
          unsaved={changeCount}
          onClose={() => setPublishing(false)}
          onPublish={async (label, changelog) => {
            if (!(await save())) return "Couldn't save your changes, so nothing was published.";
            const result = await client.publishModuleVersion(list.id, { ...(label ? { label } : {}), ...(changelog ? { changelog } : {}) }, readCsrfCookie());
            if (!result.ok) {
              return result.error === "module_empty"
                ? "Nothing in it others can see yet: make its NPCs and homebrew public first."
                : result.error === "module_too_large"
                  ? "This module is too large to publish (8 MB)."
                  : result.error === "too_many_versions"
                    ? "This module has as many versions as it can hold (200): withdraw some old ones first."
                    : result.error === "rate_limited"
                      ? "That's a lot of publishing: wait a minute and try again."
                      : describeNpcError(result);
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

/** Relabel or reword a published version (its contents stay as they were). */
function VersionDialog({ version, onClose, onSave }: { version: ModuleVersion; onClose: () => void; onSave: (label: string, changelog: string) => Promise<string | null> }) {
  const [label, setLabel] = useState(version.label);
  const [changelog, setChangelog] = useState(version.changelog ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = useGuardedClose(useChangedSince(`${label}\n${changelog}`), onClose);
  return (
    <Modal title={`Version ${version.label}`} onClose={() => void close()} closeDisabled={busy}>
      <form
        className="homebrew-fields"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!label.trim()) return setError("A version needs a label.");
          setBusy(true);
          setError(await onSave(label.trim(), changelog.trim()));
          setBusy(false);
        }}
      >
        <label className="homebrew-field">
          <span>Version</span>
          <input value={label} maxLength={40} data-autofocus onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="homebrew-field wide">
          <span>What changed (for followers)</span>
          <textarea rows={4} maxLength={4000} value={changelog} onChange={(e) => setChangelog(e.target.value)} />
        </label>
        <p className="muted wide">Only the label and notes change: what&apos;s in the version stays as it was published.</p>
        {error ? <p className="error wide">{error}</p> : null}
        <div className="inline wide">
          <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="ghost" disabled={busy} onClick={() => void close()}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}

function PublishDialog({ next, summary, skipped, unsaved, onClose, onPublish }: { next: number; summary: string; skipped: number; unsaved: number; onClose: () => void; onPublish: (label: string, changelog: string) => Promise<string | null> }) {
  const [label, setLabel] = useState("");
  const [changelog, setChangelog] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = useGuardedClose(label.trim() !== "" || changelog.trim() !== "", onClose);
  return (
    <Modal title={`Publish version ${next}`} onClose={() => void close()} closeDisabled={busy}>
      <form
        className="homebrew-fields"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(await onPublish(label.trim(), changelog.trim()));
          setBusy(false);
        }}
      >
        <p className="wide">{summary}{skipped ? ` ${skipped} private item(s) will be left out.` : ""}{unsaved ? ` Your ${unsaved} unsaved change${unsaved === 1 ? " is" : "s are"} saved first and included.` : ""}</p>
        <label className="homebrew-field">
          <span>Version</span>
          <input value={label} maxLength={40} placeholder={String(next)} onChange={(e) => setLabel(e.target.value)} />
        </label>
        <label className="homebrew-field wide">
          <span>What changed (for followers)</span>
          <textarea rows={4} maxLength={4000} value={changelog} data-autofocus placeholder={next === 1 ? "First release." : "New handout for act 2, the boss hits harder."} onChange={(e) => setChangelog(e.target.value)} />
        </label>
        <p className="muted wide">A snapshot of it and everything in it that others can see, as it is now. Later edits don't change it.</p>
        {error ? <p className="error wide">{error}</p> : null}
        <div className="inline wide">
          <button type="submit" className="primary" disabled={busy}>{busy ? "Publishing…" : `Publish v${label.trim() || next}`}</button>
          <button type="button" className="ghost" disabled={busy} onClick={() => void close()}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
