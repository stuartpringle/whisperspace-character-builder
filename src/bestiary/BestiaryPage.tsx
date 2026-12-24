import { CONTENT_VISIBILITY_LABEL } from "@whisperspace/sdk/platform-client";
import { copyName } from "../ui/copyName";
import { deleteNpcListConfirmed, shareNpcList, duplicateNpcList } from "./shareList";
import { addToModuleSection } from "../modules/moduleMembers";
import { clearLeaveGuard, confirmLeave } from "../ui/leaveGuard";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { hiddenNote, moderationItems } from "../ui/reportDialog";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CommunityNpcList, NpcList } from "@whisperspace/sdk/platform-client";
import { withMyNpcVersions, type HomebrewItem } from "@whisperspace/sdk/platform-client";
import {
  NPC_AI_DRAFT_TAG,
  NPC_FAMILY_TAG_PREFIX,
  NPC_RULES_CHAPTER_ASSET,
  NPC_TIERS,
  NPC_TYPES,
  NPC_TYPE_LABELS,
  buildNpcImagePrompt,
  extractNpcRuleTables,
  type NpcEnvelope,
  type NpcRecordV1,
  type NpcListScope,
  type NpcRuleTables,
  type NpcSummary,
  type NpcType,
  type NpcGearData,
} from "@whisperspace/sdk";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { CommunityListsView, listByline, toggleFollow } from "./CommunityLists";
import { blankNpc } from "./draft";
import { csvToNpcs, npcFromCsv, npcsToCsv } from "./npcCsv";
import { csvFilename, downloadText } from "../model/csv";
import { CsvProblemList, useCsvFile } from "../ui/csvImport";
import { contentsToCsv, csvToContents } from "./contentsCsv";
import { addContents, knownEntries, listContents } from "./listContents";
import type { OfficialEntry } from "../catalog/officialEntries";
import { NpcEditor } from "./NpcEditor";
import { NpcStatBlock } from "./StatBlock";
import { NpcImagePanel } from "./NpcImages";
import { AiGenerateDialog } from "./AiGenerate";
import { ListFormDialog, ListPickerDialog, inListsText } from "./NpcLists";
import { ListHomebrew } from "./ListHomebrew";
import { BulkActions } from "./BulkActions";
import { Menu } from "../ui/Menu";
import { PasteStatBlockDialog, StatBlockTextDialog, TemplateDialog } from "./QuickNpc";

type BestiaryUser = { id: string; email: string; isAdmin?: boolean; displayName?: string | null } | null;

type Props = {
  client: PlatformClient;
  user: BestiaryUser;
  gear: NpcGearData;
  onRequestLogin: () => void;
  /** Opens another builder page (a list's gear and feats link to the Gear and Feats pages). */
  onNavigate?: (path: string) => void;
  /** Homebrew made here (an encounter from selected NPCs), for the app's homebrew. */
  onHomebrewMade?: (item: HomebrewItem) => void;
  /** Official rules entries by key, to name the ones a list holds. */
  officialEntries?: Map<string, OfficialEntry>;
};

import { BESTIARY_PATH, MODULES_PATH } from "../app/paths";
import { copyLink } from "../ui/copyLink";
import { useShowGm } from "../ui/showGm";
import { useFlash } from "../ui/useFlash";
import { AiLabel } from "../ui/AiUse";

export { BESTIARY_PATH };

type Route =
  | { kind: "list" }
  | { kind: "new" }
  | { kind: "view"; id: string }
  | { kind: "edit"; id: string };

function parseRoute(pathname: string): Route {
  const rest = pathname.split("?")[0].replace(/^\/bestiary\/?/, "").replace(/\/+$/, "");
  if (!rest) return { kind: "list" };
  if (rest === "new") return { kind: "new" };
  const [id, action] = rest.split("/");
  return action === "edit" ? { kind: "edit", id: decodeURIComponent(id) } : { kind: "view", id: decodeURIComponent(id) };
}

const SCOPES: Array<{ id: NpcListScope; label: string; title: string; about: string; needsUser?: boolean; needsAdmin?: boolean }> = [
  { id: "default", label: "All", title: "Bestiary", about: "Official NPCs and your own." },
  { id: "official", label: "Official", title: "Official NPCs", about: "Published with the rules." },
  { id: "public", label: "Community", title: "Community NPCs", about: "Shared by other players and GMs." },
  { id: "mine", label: "My NPCs", title: "My NPCs", about: "Everything you've made or copied.", needsUser: true },
  { id: "all", label: "Everything", title: "Every NPC", about: "Including other people's private NPCs (admin only).", needsAdmin: true },
];


/** /bestiary/new?module=<list id>&section=<section id>: a module's "+ New NPC" (goes back there when done). */
const moduleTarget = () => {
  const params = new URLSearchParams(window.location.search);
  const listId = params.get("module");
  return listId ? { listId, sectionId: params.get("section") } : null;
};
const listFromUrl = () => new URLSearchParams(window.location.search).get("list");
const listLink = (id: string) => `${window.location.origin}${BESTIARY_PATH}?list=${encodeURIComponent(id)}`;

const familyOf = (tags: string[] | undefined) => tags?.find((t) => t.startsWith(NPC_FAMILY_TAG_PREFIX));

/** Keeps each AI family together (in tier order) where its first member appears. */
function groupFamilies<T extends { tier: number; tags?: string[] }>(items: T[]): T[] {
  const placed = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const family = familyOf(item.tags);
    if (!family) out.push(item);
    else if (!placed.has(family)) {
      placed.add(family);
      out.push(...items.filter((x) => familyOf(x.tags) === family).sort((a, b) => a.tier - b.tier));
    }
  }
  return out;
}

const NO_RULES = new Map<string, OfficialEntry>();

export function BestiaryPage({ client, user, gear, onRequestLogin, onNavigate, onHomebrewMade, officialEntries }: Props) {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.pathname));
  // Another page of the app (e.g. back to the module an NPC was made for).
  const leaveTo = async (path: string) => {
    if (!(await confirmLeave())) return;
    if (onNavigate) onNavigate(path);
    else window.location.assign(path);
  };
  const go = useCallback(async (path: string) => {
    if (!(await confirmLeave())) return;
    window.history.pushState({}, "", path);
    setRoute(parseRoute(path));
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const onPop = () => {
      setRoute(parseRoute(window.location.pathname));
      setListId(listFromUrl());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const [tables, setTables] = useState<NpcRuleTables | null>(null);
  // A quick start (template, pasted stat block) for the next New NPC editor, unsaved.
  const [startNpc, setStartNpc] = useState<{ key: number; record: NpcRecordV1 } | null>(null);
  const [quick, setQuick] = useState<"template" | "paste" | "text" | null>(null);
  useEffect(() => {
    let active = true;
    client
      .getRulesAsset(NPC_RULES_CHAPTER_ASSET)
      .then((chapter) => active && setTables(extractNpcRuleTables(chapter)))
      .catch(() => active && setTables(null));
    return () => {
      active = false;
    };
  }, [client]);

  // ---- lists (your own groupings) ---------------------------------------------
  const [lists, setLists] = useState<NpcList[]>([]);
  const [listId, setListId] = useState<string | null>(listFromUrl);
  const [listForm, setListForm] = useState<null | { mode: "new" } | { mode: "rename"; list: NpcList }>(null);
  /** Public lists you follow, and the one open that isn't yours (followed or opened from a link). */
  const [following, setFollowing] = useState<CommunityNpcList[]>([]);
  const [otherList, setOtherList] = useState<CommunityNpcList | null>(null);
  /** The "Community lists" view (browse public lists) instead of NPCs. */
  const [browseLists, setBrowseLists] = useState(() => new URLSearchParams(window.location.search).has("browse"));
  const activeListId = listId;
  /** Your own list, when the open list is yours (null for someone else's). */
  const activeList = lists.find((l) => l.id === activeListId) ?? null;
  /** Someone else's list being viewed (a followed module): NPCs are read and copied as its version has them. */
  const viewedList = activeListId && !activeList ? activeListId : undefined;
  /** "New NPC" from inside a list: the NPC joins it when first saved. */
  const newNpcList = useRef<string | null>(null);

  const refreshLists = useCallback(async () => {
    if (!user) {
      setLists([]);
      setFollowing([]);
      return;
    }
    const result = await client.listNpcLists();
    if (result.ok) {
      setLists(result.data.items);
      setFollowing(result.data.following ?? []);
    }
  }, [client, user]);

  // Someone else's list: its name, author and follow state (lists you own come from `lists`).
  const ownsActive = Boolean(activeList);
  useEffect(() => {
    if (!activeListId || ownsActive) return setOtherList(null);
    let active = true;
    client.getCommunityList(activeListId).then((result) => {
      if (!active) return;
      if (result.ok) setOtherList(result.data.list.owned ? null : result.data.list);
    });
    return () => {
      active = false;
    };
  }, [client, activeListId, ownsActive, user?.id]);
  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  const selectList = (id: string | null) => {
    setSelected(new Set());
    setBrowseLists(false);
    setListId(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("list", id);
    else url.searchParams.delete("list");
    window.history.replaceState(window.history.state, "", url);
  };

  const deleteList = async (list: NpcList) => {
    if (!(await deleteNpcListConfirmed(client, list))) return;
    selectList(null);
    void refreshLists();
  };

  const [listNote, setListNote] = useState("");
  const duplicateList = async (list: NpcList) => {
    const copy = await duplicateNpcList(client, list);
    if (!copy) return;
    await refreshLists();
    selectList(copy.id);
    setListNote(`Made "${copy.name}".`);
  };
  const [npcCopied, flashNpcCopied] = useFlash();
  const shareList = async (list: NpcList, share: boolean) => {
    const note = await shareNpcList(client, list, share);
    if (!note) return;
    setListNote(note);
    void refreshLists();
  };
  const copyListLink = async (id: string) => {
    if (await copyLink(listLink(id), "Link to this list")) setListNote("Link copied.");
  };
  const followOther = async (list: CommunityNpcList) => {
    if (!user) return onRequestLogin();
    const updated = await toggleFollow(client, list);
    if (!updated) return;
    setOtherList(updated);
    void refreshLists();
  };

  // ---- list -----------------------------------------------------------------
  const [scope, setScope] = useState<NpcListScope>("default");
  const [items, setItems] = useState<NpcSummary[]>([]);
  const [showGm, setShowGm] = useShowGm();
  /** NPCs of someone else's module kept back until GM content is asked for. */
  const [gmHidden, setGmHidden] = useState(0);
  const [listError, setListError] = useState("");
  const [loading, setLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState<NpcType | "all">("all");
  const [tierFilter, setTierFilter] = useState<number | "all">("all");
  const [whisperOnly, setWhisperOnly] = useState(false);
  const [search, setSearch] = useState("");

  const effectiveScope: NpcListScope =
    (scope === "mine" && !user) || (scope === "all" && !user?.isAdmin) ? "default" : scope;

  /** quiet: a background re-check (images being drawn) that leaves the list on screen. */
  const refreshList = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const [result, mine] = await Promise.all([
      client.listNpcs(effectiveScope, activeListId ? { list: activeListId, gm: showGm } : undefined),
      // Someone else's list: your own copies of its NPCs stand in for them ("my version").
      viewedList && user ? client.listNpcs("mine") : null,
    ]);
    setLoading(false);
    if (result.ok) {
      setGmHidden(result.data.gmHidden ?? 0);
      setItems(mine?.ok ? withMyNpcVersions(result.data.items, mine.data.items) : result.data.items);
      setListError("");
    } else if (result.error === "list_not_found") {
      selectList(null);
    } else if (result.error === "unauthenticated" && activeListId) {
      setItems([]);
      setListError("This list is private. Log in to see it if it's yours.");
    } else {
      setListError(describeNpcError(result));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, effectiveScope, activeListId, viewedList, user?.id, showGm]);

  useEffect(() => {
    if (route.kind === "list") void refreshList();
  }, [route.kind, refreshList, user?.id]);
  // While AI pictures are being drawn, look again now and then so they appear without a reload.
  const drawing = route.kind === "list" && items.some((i) => i.imagesPending);
  useEffect(() => {
    if (!drawing) return;
    const timer = window.setInterval(() => void refreshList(true), 15000);
    return () => window.clearInterval(timer);
  }, [drawing, refreshList]);
  useEffect(() => {
    if (route.kind === "list" && activeListId && listFromUrl() !== activeListId) selectList(activeListId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.kind, activeListId]);

  /** Newest or most used (copied, put in lists) first; "" keeps the list's own order. */
  const [order, setOrder] = useState<"" | "new" | "popular">("");
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const key = (n: (typeof items)[number]) => (order === "new" ? Date.parse(n.createdAt ?? n.updatedAt) || 0 : n.uses ?? 0);
    const ordered = order ? [...items].sort((a, b) => key(b) - key(a) || a.name.localeCompare(b.name)) : items;
    return groupFamilies(ordered).filter(
      (item) =>
        (typeFilter === "all" || item.type === typeFilter) &&
        (tierFilter === "all" || item.tier === tierFilter) &&
        (!whisperOnly || item.whisperTouched) &&
        (!q || item.name.toLowerCase().includes(q) || (item.faction ?? "").toLowerCase().includes(q))
    );
  }, [items, typeFilter, tierFilter, whisperOnly, search, order]);

  // ---- CSV (npcCsv.ts) ------------------------------------------------------------
  const csvFile = useCsvFile((file) => void importNpcCsv(file));
  const contentsFile = useCsvFile((file) => void importListContents(file));
  const [contentsVersion, setContentsVersion] = useState(0);
  const [csvBusy, setCsvBusy] = useState("");
  /** Whole records for summaries, a few at a time (the list only has summaries). */
  const fetchRecords = async (ids: string[]) => {
    const out: Array<NpcEnvelope | null> = new Array(ids.length).fill(null);
    let next = 0;
    const worker = async () => {
      while (next < ids.length) {
        const at = next++;
        const result = await client.getNpc(ids[at], activeListId ? { list: activeListId } : undefined);
        out[at] = result.ok ? result.data : null;
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, ids.length) }, worker));
    return out;
  };
  const exportNpcCsv = async () => {
    const shownNow = selectedItems.length ? selectedItems : filtered;
    setCsvBusy(`Exporting ${shownNow.length}…`);
    const records = await fetchRecords(shownNow.map((i) => i.id));
    setCsvBusy("");
    const got = records.filter((r): r is NpcEnvelope => Boolean(r));
    downloadText(csvFilename(activeList?.name ?? otherList?.name ?? `npcs ${scopeInfo.title}`), npcsToCsv(got.map((e) => ({ record: e.record, owned: e.meta.owned }))));
    if (got.length < shownNow.length) await alertDialog({ title: "Exported most of them", message: `${shownNow.length - got.length} NPC${shownNow.length - got.length === 1 ? "" : "s"} couldn't be read and were left out.` });
  };
  const importNpcCsv = async (file: File) => {
    if (!user) return onRequestLogin();
    const mine = await client.listNpcs("mine");
    const mineIds = new Set(mine.ok ? mine.data.items.map((i) => i.id) : []);
    const parsed = csvToNpcs(await file.text(), (id) => mineIds.has(id));
    const problemList = parsed.problems.length ? <CsvProblemList items={parsed.problems} /> : null;
    if (!parsed.rows.length) return alertDialog({ title: "Nothing to import", message: problemList ?? "The file has no rows." });
    const updates = parsed.rows.filter((r) => r.update).length;
    const adds = parsed.rows.length - updates;
    const ok = await confirmDialog({
      title: `Import ${file.name}?`,
      message: (
        <>
          <p>
            {[adds ? `${adds} new NPC${adds === 1 ? "" : "s"} (private)` : "", updates ? `${updates} of yours updated (pictures kept)` : ""].filter(Boolean).join(", ")}.
            {parsed.problems.length ? " These rows are skipped:" : ""}
          </p>
          {problemList}
        </>
      ),
      confirmLabel: "Import",
    });
    if (!ok) return;
    const failed: string[] = [];
    let done = 0;
    for (const row of parsed.rows) {
      setCsvBusy(`Importing ${done + failed.length + 1} of ${parsed.rows.length}…`);
      let result;
      if (row.update) {
        const current = await client.getNpc(row.update);
        if (!current.ok) {
          failed.push(`Row ${row.line} (${row.fields.name}): ${describeNpcError(current)}`);
          continue;
        }
        result = await client.updateNpc(row.update, npcFromCsv(current.data.record, row.fields), { csrfToken: csrfToken(), ifUnmodifiedSince: current.data.record.updatedAt });
      } else {
        result = await client.createNpc(npcFromCsv(blankNpc(), row.fields), { csrfToken: csrfToken(), visibility: "private" });
      }
      if (result.ok) done += 1;
      else {
        failed.push(`Row ${row.line} (${row.fields.name}): ${describeNpcError(result)}`);
        if (result.error === "npc_limit") break;
      }
    }
    setCsvBusy("");
    void refreshList();
    await alertDialog({
      title: failed.length ? "Imported some of it" : "Imported",
      message: (
        <>
          <p>{done} NPC{done === 1 ? "" : "s"} saved{adds ? " (new ones are under My NPCs)" : ""}.{failed.length ? " These weren't:" : ""}</p>
          <CsvProblemList items={failed} />
        </>
      ),
    });
  };

  // ---- a list's contents as CSV (contentsCsv.ts) -------------------------------------
  const rulesEntries = officialEntries ?? NO_RULES;
  const exportListContents = async () => {
    if (!activeList) return;
    setCsvBusy("Exporting…");
    const entries = await listContents(client, activeList.id, activeList.official ?? [], rulesEntries);
    setCsvBusy("");
    if (!entries) return alertDialog({ title: "Couldn't export it", message: "The list couldn't be loaded. Check your connection and try again." });
    downloadText(csvFilename(`${activeList.name} contents`), contentsToCsv(entries));
  };
  const importListContents = async (file: File) => {
    if (!activeList) return;
    setCsvBusy("Reading…");
    const [have, known] = await Promise.all([listContents(client, activeList.id, activeList.official ?? [], rulesEntries), knownEntries(client, rulesEntries)]);
    setCsvBusy("");
    const parsed = csvToContents(await file.text(), [...(have ?? []), ...known]);
    const held = new Set((have ?? []).map((e) => `${e.type}:${e.id}`));
    const toAdd = parsed.found.filter((e) => !held.has(`${e.type}:${e.id}`));
    const already = parsed.found.length - toAdd.length;
    if (!toAdd.length) {
      return alertDialog({
        title: "Nothing to add",
        message: (
          <>
            <p>{already ? `Everything it names that could be found is already in ${activeList.name}.` : "No rows named anything that could be found."}</p>
            <CsvProblemList items={parsed.problems} />
          </>
        ),
      });
    }
    const ok = await confirmDialog({
      title: `Add to ${activeList.name}?`,
      message: (
        <>
          <p>
            {toAdd.length} to add{already ? `, ${already} already in it` : ""}.{parsed.problems.length ? " These rows are skipped:" : ""}
          </p>
          <CsvProblemList items={parsed.problems} />
        </>
      ),
      confirmLabel: `Add ${toAdd.length}`,
    });
    if (!ok) return;
    setCsvBusy(`Adding ${toAdd.length}…`);
    const failed = await addContents(client, activeList.id, toAdd, csrfToken());
    setCsvBusy("");
    void refreshList();
    void refreshLists();
    setContentsVersion((v) => v + 1);
    await alertDialog({
      title: failed.length ? "Added some of it" : "Added",
      message: (
        <>
          <p>{toAdd.length - failed.length} added to {activeList.name}.{failed.length ? " These weren't:" : ""}</p>
          <CsvProblemList items={failed.map((f) => `${f.entry.name}: ${f.why}`)} />
        </>
      ),
    });
  };

  // ---- selection (bulk actions) ------------------------------------------------
  // Only NPCs that are shown count as selected, so a filter can't hide what an action touches.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("");
  const selectedItems = useMemo(() => filtered.filter((i) => selected.has(i.id)), [filtered, selected]);
  const lastToggled = useRef<number | null>(null);
  /** Click a card's box; Shift+click selects (or clears) the whole run from the last one clicked. */
  const toggleSelected = (index: number, shift: boolean) => {
    const id = filtered[index]?.id;
    if (!id) return;
    const last = shift ? lastToggled.current : null;
    const from = last === null ? index : Math.min(last, index);
    const to = last === null ? index : Math.max(last, index);
    setSelected((prev) => {
      const next = new Set(prev);
      const on = !prev.has(id);
      for (const item of filtered.slice(from, to + 1)) {
        if (on) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
    lastToggled.current = index;
  };
  const clearSelection = () => {
    setSelected(new Set());
    lastToggled.current = null;
  };
  const allShownSelected = filtered.length > 0 && selectedItems.length === filtered.length;

  const [aiOpen, setAiOpen] = useState(false);
  const familySizes = useMemo(() => {
    const sizes = new Map<string, number>();
    for (const item of items) {
      const family = familyOf(item.tags);
      if (family) sizes.set(family, (sizes.get(family) ?? 0) + 1);
    }
    return sizes;
  }, [items]);

  // ---- single NPC -------------------------------------------------------------
  const [current, setCurrent] = useState<NpcEnvelope | null>(null);
  const [npcError, setNpcError] = useState("");
  useDocumentTitle(
    route.kind === "new"
      ? "New NPC"
      : route.kind === "list"
        ? "Bestiary"
        : `${current?.record.id === route.id && current.record.name ? current.record.name : "NPC"} · Bestiary`
  );
  const routeId = route.kind === "view" || route.kind === "edit" ? route.id : "";
  useEffect(() => {
    if (route.kind === "new") setCurrent(null);
  }, [route.kind]);

  useEffect(() => {
    if (!routeId) return;
    if (current?.record.id === routeId) return;
    let active = true;
    setNpcError("");
    setCurrent(null);
    client.getNpc(routeId, viewedList ? { list: viewedList } : undefined).then((result) => {
      if (!active) return;
      if (result.ok) setCurrent(result.data);
      else setNpcError(describeNpcError(result));
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, routeId, current?.record.id, user?.id]);

  const [npcLists, setNpcLists] = useState<NpcList[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const currentId = route.kind === "view" && current?.record.id === routeId ? routeId : "";
  const refreshNpcLists = useCallback(async () => {
    if (!user || !currentId) return setNpcLists([]);
    const result = await client.listNpcLists(currentId);
    if (result.ok) setNpcLists(result.data.items.filter((l) => l.contains));
  }, [client, user, currentId]);
  useEffect(() => {
    void refreshNpcLists();
  }, [refreshNpcLists]);

  const copyNpc = async (id: string) => {
    if (!user) return onRequestLogin();
    const result = await client.copyNpc(id, csrfToken(), viewedList ? { list: viewedList } : undefined);
    if (!result.ok) return alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
    setCurrent(result.data);
    go(`${BESTIARY_PATH}/${encodeURIComponent(result.data.record.id)}/edit`);
  };

  /** Your own NPC, again (private, a new record: not "your version" of it, as a copy would be). */
  const duplicateNpc = async (envelope: NpcEnvelope) => {
    const result = await client.createNpc(
      { ...envelope.record, id: crypto.randomUUID(), name: copyName(envelope.record.name) },
      { csrfToken: csrfToken(), visibility: "private" }
    );
    if (!result.ok) return alertDialog({ title: "Couldn't duplicate it", message: describeNpcError(result) });
    setCurrent(result.data);
    go(`${BESTIARY_PATH}/${encodeURIComponent(result.data.record.id)}/edit`);
  };

  /** An image uploaded or drawn on the NPC's page: take only the new images and timestamp. */
  const takeImages = (record: NpcRecordV1) =>
    setCurrent((prev) => (prev && prev.record.id === record.id ? { ...prev, record: { ...prev.record, images: record.images, updatedAt: record.updatedAt } } : prev));

  /** Drops the "ai-draft" tag once someone has checked a generated NPC. */
  const markChecked = async (envelope: NpcEnvelope) => {
    const record = { ...envelope.record, tags: (envelope.record.tags ?? []).filter((t) => t !== NPC_AI_DRAFT_TAG) };
    const result = await client.updateNpc(record.id, record, { csrfToken: csrfToken(), ifUnmodifiedSince: envelope.record.updatedAt });
    if (!result.ok) return alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
    setCurrent(result.data);
  };

  /** True when it was deleted. draft: an integration's unsaved draft (the editor's Discard draft). */
  const deleteNpc = async (envelope: NpcEnvelope, draft = false): Promise<boolean> => {
    const ok = await confirmDialog(draft ? {
      title: `Discard the draft "${envelope.record.name}"?`,
      message: "It was made from The Transcribinator and hasn't been saved here. It's deleted, along with any changes you made.",
      confirmLabel: "Discard draft",
      danger: true,
    } : {
      title: `Delete "${envelope.record.name}"?`,
      message: `This can't be undone.${await inListsText(client, { kind: "npc", id: envelope.record.id })}`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return false;
    const result = await client.deleteNpc(envelope.record.id, csrfToken());
    if (!result.ok) {
      await alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
      return false;
    }
    clearLeaveGuard();  // the unsaved changes went with it
    setCurrent(null);
    void refreshList();
    go(BESTIARY_PATH);
    return true;
  };

  // ---- views ------------------------------------------------------------------
  if (route.kind === "new" || route.kind === "edit") {
    if (!user) {
      return (
        <section data-aos="fade-up" className="card cut-corner-padded">
          <h2>Bestiary</h2>
          <p>Log in to create and edit NPCs. They're saved to your account and available in the Owlbear Rodeo extension.</p>
          <button type="button" className="primary" onClick={onRequestLogin}>Log in / Sign up</button>
        </section>
      );
    }
    if (route.kind === "edit" && !current) {
      return <section data-aos="fade-up" className="card cut-corner-padded"><p>{npcError || "Loading…"}</p></section>;
    }
    if (route.kind === "edit" && current && !current.meta.editable) {
      return (
        <section data-aos="fade-up" className="card cut-corner-padded">
          <p>You can't edit this NPC, but you can copy it to your own NPCs and edit the copy.</p>
          <button type="button" className="primary" title="A copy in your NPCs to change" onClick={() => void copyNpc(current.record.id)}>Make my version</button>
        </section>
      );
    }
    const editing = route.kind === "edit" ? current : null;
    return (
      <NpcEditor
        key={editing?.record.id ?? `new:${startNpc?.key ?? ""}`}
        client={client}
        initial={editing?.record ?? startNpc?.record ?? blankNpc()}
        initialMeta={editing?.meta ?? null}
        gear={gear}
        tables={tables}
        isAdmin={Boolean(user.isAdmin)}
        onSaved={(envelope) => {
          setCurrent(envelope);
          // From a module's "+ New NPC": into its list and the section it came from.
          const fromModule = route.kind === "new" ? moduleTarget() : null;
          if (fromModule) {
            void addToModuleSection(client, fromModule.listId, fromModule.sectionId, [{ type: "npc", id: envelope.record.id }], csrfToken()).then(() => void refreshLists());
          } else if (route.kind === "new" && newNpcList.current) {
            const list = newNpcList.current;
            newNpcList.current = null;
            void client.addNpcToList(list, envelope.record.id, csrfToken()).then(() => void refreshLists());
          }
          if (route.kind === "new") {
            window.history.replaceState({}, "", `${BESTIARY_PATH}/${encodeURIComponent(envelope.record.id)}/edit${window.location.search}`);
          }
        }}
        onDiscard={editing ? () => deleteNpc(editing, true) : undefined}
        onClose={() => (moduleTarget() ? leaveTo(`${MODULES_PATH}/${encodeURIComponent(moduleTarget()!.listId)}`) : go(editing || current ? `${BESTIARY_PATH}/${encodeURIComponent((editing ?? current)!.record.id)}` : BESTIARY_PATH))}
      />
    );
  }

  if (route.kind === "view") {
    return (
      <section data-aos="fade-up" className="card cut-corner-padded npc-view">
        <div className="npc-editor-head">
          <button type="button" className="ghost" onClick={() => go(BESTIARY_PATH)}>← Bestiary</button>
          {current && (
            <div className="npc-view-actions">
              {npcCopied ? <span className="muted" role="status">Link copied</span> : null}
              <span className="tag-chip">{!current.meta.owned && current.meta.visibility === "public" ? "Community" : !current.meta.owned && current.meta.visibility === "module" ? "For GMs" : CONTENT_VISIBILITY_LABEL[current.meta.visibility]}</span>
              {current.meta.author && !current.meta.owned ? <span className="muted">by {current.meta.author}</span> : null}
              {current.meta.editable ? (
                <button type="button" className="primary" onClick={() => go(`${BESTIARY_PATH}/${encodeURIComponent(current.record.id)}/edit`)}>
                  Edit
                </button>
              ) : !current.meta.owned ? (
                <button type="button" className="primary" title="A copy in your NPCs to change" onClick={() => void copyNpc(current.record.id)}>
                  Make my version
                </button>
              ) : null}
              <Menu
                label="⋯"
                ariaLabel={`More for ${current.record.name || "this NPC"}`}
                buttonClassName="ghost icon-button"
                align="end"
                items={[
                  user && { label: "Lists…", hint: "Add it to or remove it from your lists", onSelect: () => setPickerOpen(true) },
                  current.meta.editable && !current.meta.owned && user && { label: "Make my version", hint: "A copy in your NPCs to change", onSelect: () => void copyNpc(current.record.id) },
                  current.meta.visibility !== "private" || current.meta.owned
                    ? { label: "Copy link", hint: current.meta.visibility === "private" ? "Private: only you can open it" : current.meta.visibility === "module" ? "Opens for GMs with a module or place it's in" : undefined, onSelect: () => void copyLink(`${window.location.origin}${BESTIARY_PATH}/${encodeURIComponent(current.record.id)}`, "Link to this NPC").then((ok) => ok && flashNpcCopied()) }
                    : null,
                  current.meta.owned && { label: "Duplicate", hint: "A private copy to change", onSelect: () => void duplicateNpc(current) },
                  { label: "Copy as text", hint: "The stat block in the rulebook's layout", onSelect: () => setQuick("text") },
                  current.meta.editable && { label: "Delete", danger: true, onSelect: () => void deleteNpc(current) },
                  ...moderationItems((current.meta.visibility === "public" || current.meta.visibility === "module") && !current.meta.owned ? { client, type: "npc", id: current.record.id, name: current.record.name || "this NPC" } : null, user, () => void go(BESTIARY_PATH), onRequestLogin),
                ]}
              />
            </div>
          )}
        </div>
        {quick === "text" && current ? <StatBlockTextDialog npc={current.record} gear={gear} onClose={() => setQuick(null)} /> : null}
        {current?.meta.hidden ? <p className="npc-error" role="note">{hiddenNote(!!current.meta.owned)}</p> : null}
        {current && current.meta.editable && current.record.tags?.includes(NPC_AI_DRAFT_TAG) ? (
          <div className="npc-ai-banner" role="note">
            <span><strong>AI draft.</strong> Check it before use: edit anything that doesn't fit.</span>
            <button type="button" className="ghost" onClick={() => void markChecked(current)}>Mark as checked</button>
          </div>
        ) : null}
        {current && npcLists.length ? (
          <p className="inline wrap npc-in-lists">
            <span className="muted">In lists:</span>
            {npcLists.map((l) => (
              <button key={l.id} type="button" className="tag-chip npc-list-chip" onClick={() => { setListId(l.id); void go(`${BESTIARY_PATH}?list=${encodeURIComponent(l.id)}`); }}>
                {l.name}
              </button>
            ))}
          </p>
        ) : null}
        {current && pickerOpen ? (
          <ListPickerDialog
            client={client}
            target={{ kind: "npc", id: current.record.id, name: current.record.name }}
            onClose={() => setPickerOpen(false)}
            onChanged={() => { void refreshNpcLists(); void refreshLists(); }}
          />
        ) : null}
        {current && current.meta.editable && user ? (
          <details className="npc-view-images" open={!current.record.images?.portrait || !current.record.images?.token}>
            <summary>Portrait and token</summary>
            <NpcImagePanel
              client={client}
              npc={current.record}
              draftPrompt={buildNpcImagePrompt(current.record)}
              isAdmin={Boolean(user.isAdmin)}
              savedAt={current.record.updatedAt}
              onImagesChanged={takeImages}
            />
          </details>
        ) : null}
        {current ? <NpcStatBlock npc={current.record} gear={gear} aiMade={current.meta.aiMade} /> : <p>{npcError || "Loading…"}</p>}
      </section>
    );
  }

  const scopes = SCOPES.filter((sc) => (!sc.needsUser || user) && (!sc.needsAdmin || user?.isAdmin));
  const scopeInfo = SCOPES.find((sc) => sc.id === effectiveScope) ?? SCOPES[0];
  const showScope = (id: NpcListScope) => {
    selectList(null);
    setScope(id);
  };
  const showCommunityLists = () => {
    selectList(null);
    setBrowseLists(true);
  };
  const newNpc = (start?: NpcRecordV1) => {
    if (!user) return onRequestLogin();
    newNpcList.current = activeList?.id ?? null;
    setStartNpc(start ? { key: Date.now(), record: start } : null);
    setQuick(null);
    void go(`${BESTIARY_PATH}/new`);
  };
  const filtersOn = typeFilter !== "all" || tierFilter !== "all" || whisperOnly || search.trim() !== "";
  const clearFilters = () => {
    setTypeFilter("all");
    setTierFilter("all");
    setWhisperOnly(false);
    setSearch("");
  };
  const total = activeList ? activeList.count : items.length;
  const countText = filtersOn ? `${filtered.length} of ${plural(total, "NPC")}` : plural(filtered.length, "NPC");

  return (
    <section data-aos="fade-up" className="card cut-corner-padded npc-list-page">
      <div className="bestiary-layout">
        <nav className="bestiary-side" aria-label="Bestiary views">
          <p className="side-heading">Browse</p>
          <ul className="side-list">
            {scopes.map((sc) => (
              <li key={sc.id}>
                <button type="button" className={`side-item${!activeListId && !browseLists && effectiveScope === sc.id ? " active" : ""}`}
                  aria-current={!activeListId && !browseLists && effectiveScope === sc.id ? "page" : undefined} onClick={() => showScope(sc.id)}>
                  {sc.label}
                </button>
              </li>
            ))}
            <li>
              <button type="button" className={`side-item${browseLists ? " active" : ""}`} aria-current={browseLists ? "page" : undefined} onClick={showCommunityLists}>
                Community lists
              </button>
            </li>
          </ul>
          <p className="side-heading">My lists</p>
          {user ? (
            <ul className="side-list">
              {lists.map((l) => (
                <li key={l.id}>
                  <button type="button" className={`side-item${activeListId === l.id ? " active" : ""}`}
                    aria-current={activeListId === l.id ? "page" : undefined} onClick={() => selectList(l.id)}>
                    <span className="side-item-name">{l.name}</span>
                    {l.visibility === "public" ? <span className="side-item-flag" title="Shared publicly">Public</span> : null}
                    <span className="side-item-count">{l.count + (l.homebrewCount ?? 0)}</span>
                  </button>
                </li>
              ))}
              <li>
                <button type="button" className="side-item side-add" onClick={() => setListForm({ mode: "new" })}>+ New list</button>
              </li>
            </ul>
          ) : (
            <p className="muted side-note">Log in to group NPCs into lists, one per campaign or location, say.</p>
          )}
          {user ? (
            <>
              <p className="side-heading">Following</p>
              {following.length ? (
                <ul className="side-list">
                  {following.map((l) => (
                    <li key={l.id}>
                      <button type="button" className={`side-item${activeListId === l.id ? " active" : ""}`}
                        aria-current={activeListId === l.id ? "page" : undefined} onClick={() => selectList(l.id)}>
                        <span className="side-item-name">{l.name}</span>
                        <span className="side-item-count">{l.count + (l.homebrewCount ?? 0)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted side-note">
                  Follow lists others share to keep their NPCs here.{" "}
                  <button type="button" className="link-button" onClick={showCommunityLists}>Find lists</button>
                </p>
              )}
            </>
          ) : null}
        </nav>

        <div className="bestiary-main">
          <label className="bestiary-picker">
            <span className="muted">Showing</span>
            <select
              value={browseLists ? "browse:lists" : activeListId ? `list:${activeListId}` : `scope:${effectiveScope}`}
              onChange={(e) => {
                const [kind, id] = e.target.value.split(/:(.*)/s);
                if (kind === "new") setListForm({ mode: "new" });
                else if (kind === "browse") showCommunityLists();
                else if (kind === "list") selectList(id);
                else showScope(id as NpcListScope);
              }}
            >
              <optgroup label="Browse">
                {scopes.map((sc) => <option key={sc.id} value={`scope:${sc.id}`}>{sc.label}</option>)}
                <option value="browse:lists">Community lists</option>
              </optgroup>
              {user ? (
                <optgroup label="My lists">
                  {lists.map((l) => <option key={l.id} value={`list:${l.id}`}>{l.name} ({l.count + (l.homebrewCount ?? 0)})</option>)}
                  <option value="new:">+ New list…</option>
                </optgroup>
              ) : null}
              {following.length ? (
                <optgroup label="Following">
                  {following.map((l) => <option key={l.id} value={`list:${l.id}`}>{l.name} ({l.count + (l.homebrewCount ?? 0)})</option>)}
                </optgroup>
              ) : null}
              {otherList && !following.some((l) => l.id === otherList.id) ? (
                <option value={`list:${otherList.id}`}>{otherList.name}</option>
              ) : null}
            </select>
          </label>

          <div className="bestiary-head">
            <div className="bestiary-title">
              <h2>{browseLists ? "Community lists" : activeList ? activeList.name : otherList ? otherList.name : activeListId ? "List" : scopeInfo.title}</h2>
              {browseLists ? (
                <p className="muted">Lists other players and GMs share: follow one to keep its NPCs in your bestiary and its homebrew gear and feats in your builder.</p>
              ) : activeList ? (
                <>
                  {activeList.visibility === "public" ? (
                    <p className="muted">Shared publicly · {activeList.followers ?? 0} follower{activeList.followers === 1 ? "" : "s"}</p>
                  ) : null}
                  {activeList.description ? <p className="muted">{activeList.description}</p> : null}
                  {activeList.hidden ? <p className="npc-error" role="note">{hiddenNote(true)}</p> : null}
                  {activeList.visibility === "public" && activeList.hiddenCount ? (
                    <p className="muted list-hidden-note">
                      {activeList.hiddenCount} of the {activeList.hiddenCount === 1 ? "entry" : "entries"} here {activeList.hiddenCount === 1 ? "isn't" : "aren't"} shared, so only you see{" "}
                      {activeList.hiddenCount === 1 ? "it" : "them"}. Share an NPC or homebrew entry to show it here too.
                    </p>
                  ) : null}
                </>
              ) : otherList ? (
                <>
                  <p className="muted">{listByline(otherList)}</p>
                  {otherList.description ? <p className="muted">{otherList.description}</p> : null}
                  {otherList.hidden ? <p className="npc-error" role="note">{hiddenNote(otherList.owned)}</p> : null}
                  {gmHidden ? (
                    <p className="muted list-hidden-note">
                      {gmHidden === 1 ? "1 NPC here is" : `${gmHidden} NPCs here are`} for GMs: a spoiler if you're playing it.{" "}
                      <button type="button" className="link-button" onClick={() => setShowGm(true)}>Show GM content</button>
                    </p>
                  ) : showGm && items.some((n) => n.visibility === "module" && !n.owned) ? (
                    <p className="muted list-hidden-note">
                      GM content shown. <button type="button" className="link-button" onClick={() => setShowGm(false)}>Hide it</button>
                    </p>
                  ) : null}
                </>
              ) : activeListId ? null : (
                <p className="muted">{scopeInfo.about}</p>
              )}
              {listNote ? (
                <p className="bulk-status muted" aria-live="polite">
                  {listNote} <button type="button" className="link-button" onClick={() => setListNote("")}>Dismiss</button>
                </p>
              ) : null}
            </div>
            <div className="inline bestiary-head-actions">
              {csvBusy ? <span className="muted" aria-live="polite">{csvBusy}</span> : null}
              {browseLists ? null : (
                <>
                  <Menu
                    label="CSV ▾"
                    ariaLabel="Export or import as a spreadsheet"
                    buttonClassName="ghost"
                    align="end"
                    disabled={Boolean(csvBusy)}
                    items={[
                      { label: selectedItems.length ? `Export the ${selectedItems.length} ticked` : `Export the ${filtered.length} shown`, hint: "A spreadsheet: one row per NPC", disabled: !filtered.length, onSelect: () => void exportNpcCsv() },
                      { label: "Import…", hint: "Add NPCs, or update yours, from a spreadsheet", onSelect: () => (user ? csvFile.open() : onRequestLogin()) },
                      ...(activeList
                        ? [
                            { heading: "The list" },
                            { label: "Export what's in it", hint: "NPCs, homebrew and rules entries: one row each, by name", onSelect: () => void exportListContents() },
                            { label: "Add to it from a spreadsheet…", hint: "Rows of names (or ids): rules gear and feats, your NPCs and homebrew", onSelect: contentsFile.open },
                          ]
                        : []),
                    ]}
                  />
                  {csvFile.input}
                  {contentsFile.input}
                </>
              )}
              {otherList && (otherList.following || otherList.visibility === "public") ? (
                <button type="button" className={otherList.following ? "ghost" : "primary"} aria-pressed={otherList.following} onClick={() => void followOther(otherList)}>
                  {otherList.following ? "Following ✓" : "Follow"}
                </button>
              ) : null}
              {activeList ? (
                <Menu
                  label="⋯"
                  ariaLabel="List options"
                  buttonClassName="ghost icon-button"
                  align="end"
                  items={[
                    { label: "Rename list", onSelect: () => setListForm({ mode: "rename", list: activeList }) },
                    activeList.visibility === "public"
                      ? { label: "Make private", hint: "Followers stop seeing it", onSelect: () => void shareList(activeList, false) }
                      : !activeList.hidden && { label: "Share publicly…", hint: "Anyone can find and follow it", onSelect: () => void shareList(activeList, true) },
                    activeList.visibility === "public" && { label: "Copy link", onSelect: () => void copyListLink(activeList.id) },
                    { label: "Duplicate list", hint: "A private copy with the same NPCs", onSelect: () => void duplicateList(activeList) },
                    { label: "Delete list", hint: "Its NPCs stay in your bestiary", danger: true, onSelect: () => void deleteList(activeList) },
                  ]}
                />
              ) : otherList ? (
                <Menu
                  label="⋯"
                  ariaLabel="List options"
                  buttonClassName="ghost icon-button"
                  align="end"
                  items={[
                    { label: "Copy link", onSelect: () => void copyListLink(otherList.id) },
                    ...moderationItems(otherList.visibility === "public" ? { client, type: "list", id: otherList.id, name: otherList.name } : null, user, () => selectList(null), onRequestLogin),
                  ]}
                />
              ) : null}
              <Menu
                label="New NPC ▾"
                buttonClassName="primary"
                align="end"
                items={[
                  { label: "Blank NPC", hint: activeList ? `Joins ${activeList.name}` : "Fill in the stat block yourself", onSelect: () => newNpc() },
                  { label: "From a template…", hint: "Guard, thug, sniper, beast…: pick a role and tier", onSelect: () => (user ? setQuick("template") : onRequestLogin()) },
                  { label: "Paste a stat block…", hint: "Text laid out like the rulebook's", onSelect: () => (user ? setQuick("paste") : onRequestLogin()) },
                  user?.isAdmin && { label: "Generate with AI…", hint: "Describe NPCs; the AI drafts them", onSelect: () => setAiOpen(true) },
                ]}
              />
              {quick === "template" ? <TemplateDialog tables={tables} gear={gear} onPick={newNpc} onClose={() => setQuick(null)} /> : null}
              {quick === "paste" ? <PasteStatBlockDialog gear={gear} onPick={newNpc} onClose={() => setQuick(null)} /> : null}
            </div>
          </div>

          {browseLists ? (
            <CommunityListsView
              client={client}
              user={user}
              onOpen={(id) => selectList(id)}
              onOpenModule={(path) => void leaveTo(path)}
              onFollowChanged={() => void refreshLists()}
              onRequestLogin={onRequestLogin}
            />
          ) : (<>
          <div className="bestiary-filters">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or faction" aria-label="Search by name or faction" />
            <select aria-label="Type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as NpcType | "all")}>
              <option value="all">All types</option>
              {NPC_TYPES.map((t) => <option key={t} value={t}>{NPC_TYPE_LABELS[t]}</option>)}
            </select>
            <select aria-label="Tier" value={tierFilter} onChange={(e) => setTierFilter(e.target.value === "all" ? "all" : Number(e.target.value))}>
              <option value="all">All tiers</option>
              {NPC_TIERS.map((t) => <option key={t} value={t}>Tier {t}</option>)}
            </select>
            <label className="npc-check">
              <input type="checkbox" checked={whisperOnly} onChange={(e) => setWhisperOnly(e.target.checked)} />
              Whisper-Touched
            </label>
            <select aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value as "" | "new" | "popular")}>
              <option value="">Usual order</option>
              <option value="new">Newest first</option>
              <option value="popular">Most used first</option>
            </select>
          </div>

          <div className={`bestiary-results${selectedItems.length ? " selecting" : ""}`} role="region" aria-label={selectedItems.length ? "Selected NPCs" : "Results"}>
            {user && filtered.length ? (
              <input
                type="checkbox"
                className="select-all"
                aria-label={allShownSelected ? "Clear selection" : `Select all ${filtered.length} shown`}
                title={allShownSelected ? "Clear selection" : "Select all shown"}
                checked={allShownSelected}
                ref={(el) => {
                  if (el) el.indeterminate = selectedItems.length > 0 && !allShownSelected;
                }}
                onChange={() => (allShownSelected ? clearSelection() : setSelected(new Set(filtered.map((i) => i.id))))}
              />
            ) : null}
            {selectedItems.length && user ? (
              <BulkActions
                client={client}
                selected={selectedItems}
                isAdmin={Boolean(user.isAdmin)}
                lists={lists}
                activeList={activeList}
                viewedList={viewedList}
                onChanged={() => { void refreshList(); void refreshLists(); }}
                onClear={clearSelection}
                onStatus={setBulkStatus}
                onOpen={(path) => void leaveTo(path)}
                onHomebrewMade={onHomebrewMade}
              />
            ) : (
              <>
                <span className="muted">{loading && !items.length ? "Loading…" : countText}</span>
                {filtersOn ? <button type="button" className="link-button" onClick={clearFilters}>Clear filters</button> : null}
              </>
            )}
          </div>
          {bulkStatus ? (
            <p className="bulk-status muted" aria-live="polite">
              {bulkStatus}
              <button type="button" className="link-button" onClick={() => setBulkStatus("")}>Dismiss</button>
            </p>
          ) : null}

          {listError && <p className="npc-error">{listError}</p>}
          {!loading && !listError && filtered.length === 0 && (
            <p className="muted bestiary-empty">
              {items.length === 0
                ? (activeList ?? otherList)?.homebrewCount
                  ? "No NPCs in this list."
                  : activeList
                  ? "This list is empty. Tick NPCs in another view and use Add to list, make a New NPC while this list is open, or add homebrew with Add to list… on the Gear, Feats, Encounters, Handouts and Pregens pages."
                  : activeListId
                  ? "Nothing here you can see yet."
                  : effectiveScope === "official" || (effectiveScope === "default" && !user)
                  ? "No official NPCs have been published yet."
                  : "No NPCs here yet."
                : "No NPCs match these filters."}
            </p>
          )}
          <ul className="npc-card-grid">
            {filtered.map((item, index) => {
              const isSelected = selected.has(item.id);
              const family = familyOf(item.tags);
              const familySize = family ? familySizes.get(family) ?? 0 : 0;
              const href = `${BESTIARY_PATH}/${encodeURIComponent(item.id)}`;
              return (
                <li key={item.id} className={`npc-card${isSelected ? " selected" : ""}`}>
                  {user ? (
                    <input
                      type="checkbox"
                      className="npc-card-check"
                      aria-label={`Select ${item.name}`}
                      checked={isSelected}
                      onChange={() => undefined}
                      onClick={(e) => toggleSelected(index, e.shiftKey)}
                    />
                  ) : null}
                  <a
                    className="npc-card-link"
                    href={href}
                    onClick={(e) => {
                      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      void go(href);
                    }}
                  >
                    {item.images.token || item.images.portrait ? (
                      <img src={item.images.token || item.images.portrait} alt="" className="npc-card-image" />
                    ) : (
                      <span className={`npc-card-image placeholder${item.imagesPending ? " drawing" : ""}`} aria-hidden="true">{item.name.slice(0, 1).toUpperCase() || "?"}</span>
                    )}
                    <span className="npc-card-text">
                      <strong>{item.name}</strong>
                      <span className="muted npc-card-meta">
                        Tier {item.tier} · {NPC_TYPE_LABELS[item.type]}
                        {item.faction ? ` · ${item.faction}` : ""}
                        {item.versionOf ? ` · My version (of ${item.versionOf.name}${item.versionOf.author ? ` by ${item.versionOf.author}` : ""})${item.versionOf.updated ? " · original updated since" : ""}` : ""}
                        {!item.owned && item.author ? ` · by ${item.author}` : ""}
                      </span>
                      <CardChips item={item} familySize={familySize} />
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          {activeListId ? (
            <ListHomebrew
                gm={showGm}
                onShowGm={() => setShowGm(true)}
              key={`${activeListId}:${contentsVersion}`}
              client={client}
              listId={activeListId}
              official={(activeList ?? (otherList?.id === activeListId ? otherList : null))?.official ?? []}
              officialEntries={officialEntries}
              owned={Boolean(activeList)}
              onOpen={(path) => (onNavigate ? onNavigate(path) : window.location.assign(path))}
              onChanged={() => void refreshLists()}
            />
          ) : null}
          </>)}
        </div>
      </div>

      {aiOpen ? (
        <AiGenerateDialog
          client={client}
          gear={gear}
          onClose={() => setAiOpen(false)}
          onSaved={() => { void refreshList(); void refreshLists(); }}
          lists={lists}
          defaultListId={activeList?.id ?? null}
          onOpen={(id) => { setAiOpen(false); go(`${BESTIARY_PATH}/${encodeURIComponent(id)}`); }}
        />
      ) : null}
      {listForm ? (
        <ListFormDialog
          title={listForm.mode === "new" ? "New list" : "Rename list"}
          submitLabel={listForm.mode === "new" ? "Create list" : "Save"}
          initial={listForm.mode === "rename" ? { name: listForm.list.name, description: listForm.list.description } : undefined}
          onClose={() => setListForm(null)}
          onSubmit={async (fields) => {
            const result =
              listForm.mode === "new"
                ? await client.createNpcList(fields, csrfToken())
                : await client.updateNpcList(listForm.list.id, fields, csrfToken());
            if (!result.ok) return describeNpcError(result);
            await refreshLists();
            selectList(result.data.list.id);
            return "";
          }}
        />
      ) : null}
    </section>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;


/** The few labels worth a glance: who it belongs to (when not simply yours and private), and flags. */
function CardChips({ item, familySize }: { item: NpcSummary; familySize: number }) {
  const owner =
    item.visibility === "official"
      ? { label: "Official", title: "Published with the rules" }
      : !item.owned
        ? item.visibility === "module"
          ? { label: "For GMs", title: "Part of its author's modules, not in the community" }
          : { label: "Community", title: "Shared by someone else" }
        : item.visibility === "public"
          ? { label: "Public", title: "Yours, shared in Community" }
          : item.visibility === "module"
            ? { label: CONTENT_VISIBILITY_LABEL.module, title: "Yours: GMs with your modules and places have it" }
            : null;
  const chips = [
    owner && <span key="o" className="tag-chip" title={owner.title}>{owner.label}</span>,
    item.whisperTouched && <span key="w" className="tag-chip npc-whisper-chip">Whisper-Touched</span>,
    item.imagesPending && <span key="d" className="tag-chip npc-drawing-chip" title="The AI is drawing its portrait and token">Drawing images…</span>,
    item.tags?.includes(NPC_AI_DRAFT_TAG) && <span key="a" className="tag-chip npc-ai-chip" title="AI-written; not yet checked">AI draft</span>,
    !item.tags?.includes(NPC_AI_DRAFT_TAG) && <AiLabel key="ai" item={item} />,
    familySize > 1 && <span key="f" className="tag-chip" title="Generated together as tiers of one NPC">Family of {familySize}</span>,
    item.visibility === "public" && (item.uses ?? 0) > 0 && (
      <span key="u" className="tag-chip" title="Others who copied it or put it in a list">Used by {item.uses}</span>
    ),
  ].filter(Boolean);
  return chips.length ? <span className="npc-card-chips">{chips}</span> : null;
}
