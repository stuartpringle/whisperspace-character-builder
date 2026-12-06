import { clearLeaveGuard, confirmLeave } from "../ui/leaveGuard";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NpcList } from "@whisperspace/sdk/platform-client";
import {
  NPC_AI_DRAFT_TAG,
  NPC_FAMILY_TAG_PREFIX,
  NPC_RULES_CHAPTER_ASSET,
  NPC_TIERS,
  NPC_TYPES,
  NPC_TYPE_LABELS,
  extractNpcRuleTables,
  type NpcEnvelope,
  type NpcListScope,
  type NpcRuleTables,
  type NpcSummary,
  type NpcType,
  type NpcGearData,
} from "@whisperspace/sdk";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { blankNpc } from "./draft";
import { NpcEditor } from "./NpcEditor";
import { NpcStatBlock } from "./StatBlock";
import { AiGenerateDialog } from "./AiGenerate";
import { ListFormDialog, ListPickerDialog } from "./NpcLists";
import { BulkActionBar } from "./BulkActions";

type BestiaryUser = { id: string; email: string; isAdmin?: boolean } | null;

type Props = {
  client: PlatformClient;
  user: BestiaryUser;
  gear: NpcGearData;
  onRequestLogin: () => void;
};

export const BESTIARY_PATH = "/bestiary";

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

const SCOPES: Array<{ id: NpcListScope; label: string; needsUser?: boolean; needsAdmin?: boolean }> = [
  { id: "default", label: "Official + mine" },
  { id: "official", label: "Official" },
  { id: "public", label: "Community" },
  { id: "mine", label: "Mine", needsUser: true },
  { id: "all", label: "Everything (admin)", needsAdmin: true },
];

const VISIBILITY_BADGE: Record<string, string> = { official: "Official", public: "Public", private: "Private" };

const listFromUrl = () => new URLSearchParams(window.location.search).get("list");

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

export function BestiaryPage({ client, user, gear, onRequestLogin }: Props) {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.pathname));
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
  const activeListId = user ? listId : null;
  const activeList = lists.find((l) => l.id === activeListId) ?? null;
  /** "New NPC" from inside a list: the NPC joins it when first saved. */
  const newNpcList = useRef<string | null>(null);

  const refreshLists = useCallback(async () => {
    if (!user) return setLists([]);
    const result = await client.listNpcLists();
    if (result.ok) setLists(result.data.items);
  }, [client, user]);
  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  const selectList = (id: string | null) => {
    setListId(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("list", id);
    else url.searchParams.delete("list");
    window.history.replaceState(window.history.state, "", url);
  };

  const deleteList = async (list: NpcList) => {
    const ok = await confirmDialog({
      title: `Delete the list "${list.name}"?`,
      message: "Only the list goes: its NPCs stay in your bestiary.",
      confirmLabel: "Delete list",
      danger: true,
    });
    if (!ok) return;
    const result = await client.deleteNpcList(list.id, csrfToken());
    if (!result.ok) return alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
    selectList(null);
    void refreshLists();
  };

  // ---- list -----------------------------------------------------------------
  const [scope, setScope] = useState<NpcListScope>("default");
  const [items, setItems] = useState<NpcSummary[]>([]);
  const [listError, setListError] = useState("");
  const [loading, setLoading] = useState(false);
  const [typeFilter, setTypeFilter] = useState<NpcType | "all">("all");
  const [tierFilter, setTierFilter] = useState<number | "all">("all");
  const [whisperOnly, setWhisperOnly] = useState(false);
  const [search, setSearch] = useState("");

  const effectiveScope: NpcListScope =
    (scope === "mine" && !user) || (scope === "all" && !user?.isAdmin) ? "default" : scope;

  const refreshList = useCallback(async () => {
    setLoading(true);
    const result = await client.listNpcs(effectiveScope, activeListId ? { list: activeListId } : undefined);
    setLoading(false);
    if (result.ok) {
      setItems(result.data.items);
      setListError("");
    } else if (result.error === "list_not_found") {
      selectList(null);
    } else {
      setListError(describeNpcError(result));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, effectiveScope, activeListId]);

  useEffect(() => {
    if (route.kind === "list") void refreshList();
  }, [route.kind, refreshList, user?.id]);
  useEffect(() => {
    if (route.kind === "list" && activeListId && listFromUrl() !== activeListId) selectList(activeListId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.kind, activeListId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groupFamilies(items).filter(
      (item) =>
        (typeFilter === "all" || item.type === typeFilter) &&
        (tierFilter === "all" || item.tier === tierFilter) &&
        (!whisperOnly || item.whisperTouched) &&
        (!q || item.name.toLowerCase().includes(q) || (item.faction ?? "").toLowerCase().includes(q))
    );
  }, [items, typeFilter, tierFilter, whisperOnly, search]);

  // ---- selection (bulk actions) ------------------------------------------------
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectedItems = useMemo(() => items.filter((i) => selected.has(i.id)), [items, selected]);
  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };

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
    client.getNpc(routeId).then((result) => {
      if (!active) return;
      if (result.ok) setCurrent(result.data);
      else setNpcError(describeNpcError(result));
    });
    return () => {
      active = false;
    };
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
    const result = await client.copyNpc(id, csrfToken());
    if (!result.ok) return alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
    setCurrent(result.data);
    go(`${BESTIARY_PATH}/${encodeURIComponent(result.data.record.id)}/edit`);
  };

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
      message: "This can't be undone.",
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
        <section className="card cut-corner-padded">
          <h2>Bestiary</h2>
          <p>Log in to create and edit NPCs. They're saved to your account and available in the Owlbear Rodeo extension.</p>
          <button type="button" className="primary" onClick={onRequestLogin}>Log in / Sign up</button>
        </section>
      );
    }
    if (route.kind === "edit" && !current) {
      return <section className="card cut-corner-padded"><p>{npcError || "Loading…"}</p></section>;
    }
    if (route.kind === "edit" && current && !current.meta.editable) {
      return (
        <section className="card cut-corner-padded">
          <p>You can't edit this NPC, but you can copy it to your own NPCs and edit the copy.</p>
          <button type="button" className="primary" onClick={() => void copyNpc(current.record.id)}>Copy to my NPCs</button>
        </section>
      );
    }
    const editing = route.kind === "edit" ? current : null;
    return (
      <NpcEditor
        key={editing?.record.id ?? "new"}
        client={client}
        initial={editing?.record ?? blankNpc()}
        initialMeta={editing?.meta ?? null}
        gear={gear}
        tables={tables}
        isAdmin={Boolean(user.isAdmin)}
        onSaved={(envelope) => {
          setCurrent(envelope);
          if (route.kind === "new" && newNpcList.current) {
            const list = newNpcList.current;
            newNpcList.current = null;
            void client.addNpcToList(list, envelope.record.id, csrfToken()).then(() => void refreshLists());
          }
          if (route.kind === "new") {
            window.history.replaceState({}, "", `${BESTIARY_PATH}/${encodeURIComponent(envelope.record.id)}/edit${window.location.search}`);
          }
        }}
        onDiscard={editing ? () => deleteNpc(editing, true) : undefined}
        onClose={() => go(editing || current ? `${BESTIARY_PATH}/${encodeURIComponent((editing ?? current)!.record.id)}` : BESTIARY_PATH)}
      />
    );
  }

  if (route.kind === "view") {
    return (
      <section className="card cut-corner-padded npc-view">
        <div className="npc-editor-head">
          <button type="button" className="ghost" onClick={() => go(BESTIARY_PATH)}>← Bestiary</button>
          {current && (
            <div className="inline wrap">
              <span className="tag-chip">{VISIBILITY_BADGE[current.meta.visibility]}</span>
              {current.meta.editable && (
                <button type="button" className="primary" onClick={() => go(`${BESTIARY_PATH}/${encodeURIComponent(current.record.id)}/edit`)}>
                  Edit
                </button>
              )}
              {user && (
                <button type="button" className="ghost" onClick={() => setPickerOpen(true)}>Lists</button>
              )}
              {!current.meta.owned && (
                <button type="button" className="ghost" onClick={() => void copyNpc(current.record.id)}>
                  Copy to my NPCs
                </button>
              )}
              {current.meta.editable && (
                <button type="button" className="ghost danger" onClick={() => void deleteNpc(current)}>Delete</button>
              )}
            </div>
          )}
        </div>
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
            npcId={current.record.id}
            npcName={current.record.name}
            onClose={() => setPickerOpen(false)}
            onChanged={() => { void refreshNpcLists(); void refreshLists(); }}
          />
        ) : null}
        {current ? <NpcStatBlock npc={current.record} gear={gear} /> : <p>{npcError || "Loading…"}</p>}
      </section>
    );
  }

  return (
    <section className="card cut-corner-padded npc-list-page">
      <div className="npc-editor-head">
        <div>
          <h2>Bestiary</h2>
          <p className="muted">Enemies, creatures and other NPCs, built with the rules' NPC stat blocks.</p>
        </div>
        <div className="inline wrap">
          {user ? (
            <button type="button" className={selecting ? "primary" : "ghost"} aria-pressed={selecting} onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
              {selecting ? "Done selecting" : "Select"}
            </button>
          ) : null}
          {user?.isAdmin ? (
            <button type="button" className="ghost" onClick={() => setAiOpen(true)}>Generate with AI</button>
          ) : null}
          <button
            type="button"
            className="primary"
            onClick={() => {
              if (!user) return onRequestLogin();
              newNpcList.current = activeListId;
              void go(`${BESTIARY_PATH}/new`);
            }}
          >
            New NPC
          </button>
        </div>
      </div>
      {aiOpen ? (
        <AiGenerateDialog
          client={client}
          gear={gear}
          onClose={() => setAiOpen(false)}
          onSaved={() => { void refreshList(); void refreshLists(); }}
          lists={lists}
          defaultListId={activeListId}
          onOpen={(id) => { setAiOpen(false); go(`${BESTIARY_PATH}/${encodeURIComponent(id)}`); }}
        />
      ) : null}

      <div className="npc-filters">
        <div className="inline wrap">
          {SCOPES.filter((s) => (!s.needsUser || user) && (!s.needsAdmin || user?.isAdmin)).map((s) => (
            <button key={s.id} type="button" className={!activeListId && effectiveScope === s.id ? "primary" : "ghost"} onClick={() => { selectList(null); setScope(s.id); }}>
              {s.label}
            </button>
          ))}
        </div>
        {user ? (
          <div className="inline wrap npc-lists-row">
            <span className="muted">Lists:</span>
            {lists.map((l) => (
              <button key={l.id} type="button" className={activeListId === l.id ? "primary" : "ghost"} aria-pressed={activeListId === l.id}
                onClick={() => selectList(activeListId === l.id ? null : l.id)}>
                {l.name} <span className="npc-list-count">{l.count}</span>
              </button>
            ))}
            <button type="button" className="ghost" onClick={() => setListForm({ mode: "new" })}>+ New list</button>
          </div>
        ) : null}
        {activeList ? (
          <div className="npc-list-banner">
            <div>
              <strong>{activeList.name}</strong>
              <span className="muted"> · {activeList.count} NPC{activeList.count === 1 ? "" : "s"}</span>
              {activeList.description ? <p className="muted">{activeList.description}</p> : null}
            </div>
            <div className="inline wrap">
              <button type="button" className="ghost" onClick={() => setListForm({ mode: "rename", list: activeList })}>Rename</button>
              <button type="button" className="ghost danger" onClick={() => void deleteList(activeList)}>Delete list</button>
            </div>
          </div>
        ) : null}
        <div className="inline wrap">
          <button type="button" className={typeFilter === "all" ? "primary" : "ghost"} onClick={() => setTypeFilter("all")}>
            All types
          </button>
          {NPC_TYPES.map((t) => (
            <button key={t} type="button" className={typeFilter === t ? "primary" : "ghost"} onClick={() => setTypeFilter(t)}>
              {NPC_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
        <div className="npc-filter-row">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or faction" />
          <select value={tierFilter} onChange={(e) => setTierFilter(e.target.value === "all" ? "all" : Number(e.target.value))}>
            <option value="all">All tiers</option>
            {NPC_TIERS.map((t) => <option key={t} value={t}>Tier {t}</option>)}
          </select>
          <label className="npc-check">
            <input type="checkbox" checked={whisperOnly} onChange={(e) => setWhisperOnly(e.target.checked)} />
            Whisper-Touched only
          </label>
        </div>
      </div>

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

      {listError && <p className="npc-error">{listError}</p>}
      {loading && items.length === 0 && <p className="muted">Loading…</p>}
      {!loading && !listError && filtered.length === 0 && (
        <p className="muted">
          {items.length === 0
            ? activeListId
              ? "This list is empty. Open an NPC and use Lists to add it, or make a New NPC while the list is selected."
              : effectiveScope === "official" || (effectiveScope === "default" && !user)
              ? "No official NPCs have been published yet."
              : "No NPCs here yet."
            : "No NPCs match these filters."}
        </p>
      )}
      {selecting ? (
        <div className="inline wrap bulk-select-row">
          <span className="muted">Click NPCs to select them.</span>
          <button type="button" className="ghost" onClick={() => setSelected(new Set(filtered.map((i) => i.id)))}>
            Select all shown ({filtered.length})
          </button>
          {selected.size ? <button type="button" className="ghost" onClick={() => setSelected(new Set())}>Select none</button> : null}
        </div>
      ) : null}
      {selecting && selectedItems.length ? (
        <BulkActionBar
          client={client}
          selected={selectedItems}
          isAdmin={Boolean(user?.isAdmin)}
          lists={lists}
          activeList={activeList}
          onChanged={() => { void refreshList(); void refreshLists(); }}
          onClear={() => setSelected(new Set())}
        />
      ) : null}
      <ul className="npc-card-grid">
        {filtered.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={`npc-card${selecting ? " selectable" : ""}${selected.has(item.id) ? " selected" : ""}`}
              aria-pressed={selecting ? selected.has(item.id) : undefined}
              onClick={() => (selecting ? toggleSelected(item.id) : go(`${BESTIARY_PATH}/${encodeURIComponent(item.id)}`))}
            >
              {selecting ? <span className="npc-card-check" aria-hidden="true">{selected.has(item.id) ? "✓" : ""}</span> : null}
              {item.images.token || item.images.portrait ? (
                <img src={item.images.token || item.images.portrait} alt="" className="npc-card-image" />
              ) : (
                <span className="npc-card-image placeholder">{item.name.slice(0, 1).toUpperCase() || "?"}</span>
              )}
              <span className="npc-card-text">
                <strong>{item.name}</strong>
                <span className="muted">
                  Tier {item.tier} · {NPC_TYPE_LABELS[item.type]}
                  {item.faction ? ` · ${item.faction}` : ""}
                </span>
                <span className="inline wrap">
                  <span className="tag-chip">{item.owned && item.visibility !== "official" ? `Mine · ${VISIBILITY_BADGE[item.visibility]}` : VISIBILITY_BADGE[item.visibility]}</span>
                  {item.whisperTouched && <span className="tag-chip npc-whisper-chip">Whisper-Touched</span>}
                  {item.tags?.includes(NPC_AI_DRAFT_TAG) && <span className="tag-chip npc-ai-chip">AI draft</span>}
                  {familyOf(item.tags) && (familySizes.get(familyOf(item.tags)!) ?? 0) > 1 && (
                    <span className="tag-chip">Family of {familySizes.get(familyOf(item.tags)!)}</span>
                  )}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
