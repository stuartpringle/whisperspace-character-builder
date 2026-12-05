import { confirmLeave } from "../ui/leaveGuard";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { useDocumentTitle } from "../ui/useDocumentTitle";
import { useCallback, useEffect, useMemo, useState } from "react";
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
  const rest = pathname.replace(/^\/bestiary\/?/, "").replace(/\/+$/, "");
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
    const onPop = () => setRoute(parseRoute(window.location.pathname));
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
    const result = await client.listNpcs(effectiveScope);
    setLoading(false);
    if (result.ok) {
      setItems(result.data.items);
      setListError("");
    } else {
      setListError(describeNpcError(result));
    }
  }, [client, effectiveScope]);

  useEffect(() => {
    if (route.kind === "list") void refreshList();
  }, [route.kind, refreshList, user?.id]);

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

  const deleteNpc = async (envelope: NpcEnvelope) => {
    const ok = await confirmDialog({
      title: `Delete "${envelope.record.name}"?`,
      message: "This can't be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    const result = await client.deleteNpc(envelope.record.id, csrfToken());
    if (!result.ok) return alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
    setCurrent(null);
    go(BESTIARY_PATH);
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
          if (route.kind === "new") {
            window.history.replaceState({}, "", `${BESTIARY_PATH}/${encodeURIComponent(envelope.record.id)}/edit${window.location.search}`);
          }
        }}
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
          {user?.isAdmin ? (
            <button type="button" className="ghost" onClick={() => setAiOpen(true)}>Generate with AI</button>
          ) : null}
          <button type="button" className="primary" onClick={() => (user ? go(`${BESTIARY_PATH}/new`) : onRequestLogin())}>
            New NPC
          </button>
        </div>
      </div>
      {aiOpen ? (
        <AiGenerateDialog
          client={client}
          gear={gear}
          onClose={() => setAiOpen(false)}
          onSaved={() => void refreshList()}
          onOpen={(id) => { setAiOpen(false); go(`${BESTIARY_PATH}/${encodeURIComponent(id)}`); }}
        />
      ) : null}

      <div className="npc-filters">
        <div className="inline wrap">
          {SCOPES.filter((s) => (!s.needsUser || user) && (!s.needsAdmin || user?.isAdmin)).map((s) => (
            <button key={s.id} type="button" className={effectiveScope === s.id ? "primary" : "ghost"} onClick={() => setScope(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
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

      {listError && <p className="npc-error">{listError}</p>}
      {loading && items.length === 0 && <p className="muted">Loading…</p>}
      {!loading && !listError && filtered.length === 0 && (
        <p className="muted">
          {items.length === 0
            ? effectiveScope === "official" || (effectiveScope === "default" && !user)
              ? "No official NPCs have been published yet."
              : "No NPCs here yet."
            : "No NPCs match these filters."}
        </p>
      )}
      <ul className="npc-card-grid">
        {filtered.map((item) => (
          <li key={item.id}>
            <button type="button" className="npc-card" onClick={() => go(`${BESTIARY_PATH}/${encodeURIComponent(item.id)}`)}>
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
