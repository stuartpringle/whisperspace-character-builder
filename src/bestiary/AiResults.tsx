import { useEffect, useRef, useState } from "react";
import {
  NPC_FAMILY_TAG_PREFIX,
  NPC_TYPE_LABELS,
  type NpcEnvelope,
  type NpcGearData,
  type NpcGenerateInput,
  type NpcGenerateJob,
  type NpcImageJob,
  type NpcImageKind,
  type NpcTier,
  type NpcType,
} from "@whisperspace/sdk";
import { confirmDialog } from "../ui/dialogs";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { NpcStatBlock } from "./StatBlock";

// The drafts one AI request saved: an accordion of full stat blocks (the first one open), each
// with Open, Regenerate (a new take at the same tier that replaces it, kept in its family) and
// Delete.

const POLL_MS = 3000;
const PICTURE_POLL_MS = 5000;

type Pictures = Partial<Record<NpcImageKind, NpcImageJob>>;
const KINDS: NpcImageKind[] = ["portrait", "token"];
const isDrawing = (job?: NpcImageJob) => job?.status === "queued" || job?.status === "running";
/** Unknown yet, or a picture still being drawn. */
const picturesPending = (p?: Pictures) => !p || KINDS.some((k) => isDrawing(p[k]));

function pictureNote(p?: Pictures): string | null {
  if (!p) return null;
  const parts = KINDS.flatMap((k) => {
    const job = p[k];
    if (isDrawing(job)) return [`drawing the ${k}…`];
    if (job?.status === "failed") return [`the ${k} failed (${job.error ?? "no reason given"})`];
    return [];
  });
  return parts.length ? `Pictures: ${parts.join("; ")}` : null;
}

export type AiResultSummary = { id: string; name: string; tier: NpcTier; type: NpcType; notes: string[] };

type Row = AiResultSummary & {
  /** undefined = loading, null = couldn't load. */
  envelope?: NpcEnvelope | null;
  regen?: NpcGenerateJob;
  error?: string;
};

const isPending = (job?: NpcGenerateJob) => job?.status === "queued" || job?.status === "running";
const familyIdOf = (envelope?: NpcEnvelope | null) =>
  envelope?.record.tags?.find((t) => t.startsWith(NPC_FAMILY_TAG_PREFIX))?.slice(NPC_FAMILY_TAG_PREFIX.length);

type Props = {
  client: PlatformClient;
  gear: NpcGearData;
  npcs: AiResultSummary[];
  /** The request that made them (regenerating reuses it). */
  input: NpcGenerateInput;
  onSaved: () => void;
  onOpen: (id: string) => void;
};

export function AiResults({ client, gear, npcs, input, onSaved, onOpen }: Props) {
  const [rows, setRows] = useState<Row[]>(npcs);
  const [open, setOpen] = useState<Set<string>>(() => new Set(npcs[0] ? [npcs[0].id] : []));
  const finished = useRef(new Set<string>());
  // Picture jobs per NPC (when the request asked for pictures).
  const [pictures, setPictures] = useState<Record<string, Pictures>>({});
  const picturesRef = useRef(pictures);
  picturesRef.current = pictures;
  const patchRow = (id: string, next: Partial<Row>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...next } : r)));

  // Load each draft's full record (new rows included).
  const toLoad = rows.filter((r) => r.envelope === undefined).map((r) => r.id).join(",");
  useEffect(() => {
    if (!toLoad) return;
    let active = true;
    for (const id of toLoad.split(",")) {
      void client.getNpc(id).then((result) => {
        if (active) patchRow(id, { envelope: result.ok ? result.data : null });
      });
    }
    return () => {
      active = false;
    };
  }, [client, toLoad]);

  // Poll the rows being regenerated; a finished one replaces the old draft.
  const pendingIds = rows.filter((r) => isPending(r.regen)).map((r) => r.id).join(",");
  useEffect(() => {
    if (!pendingIds) return;
    const timer = window.setInterval(() => {
      for (const row of rows.filter((r) => isPending(r.regen))) {
        void client.getNpcGenerateJob(row.regen!.id).then(async (result) => {
          if (!result.ok) return;
          const job = result.data.job;
          if (isPending(job)) return patchRow(row.id, { regen: job });
          if (finished.current.has(job.id)) return;
          finished.current.add(job.id);
          const made = job.status === "done" && job.result?.kind === "npcs" ? job.result.npcs[0] : null;
          if (!made) return patchRow(row.id, { regen: undefined, error: `Regenerating failed: ${job.error ?? "no NPC came back"}` });
          // The new draft is saved; drop the one it replaces.
          await client.deleteNpc(row.id, csrfToken());
          setRows((prev) => prev.map((r) => (r.id === row.id ? { ...made } : r)));
          setOpen((prev) => {
            const next = new Set(prev);
            if (next.delete(row.id)) next.add(made.id);
            return next;
          });
          onSaved();
        });
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
    // `rows` is read fresh on each run of this effect, which restarts when the pending set changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, pendingIds, onSaved]);

  // Watch the pictures being drawn; reload a stat block when one of its pictures lands.
  const watchIds = input.autoImages
    ? rows.filter((r) => !isPending(r.regen) && picturesPending(pictures[r.id])).map((r) => r.id).join(",")
    : "";
  useEffect(() => {
    if (!watchIds) return;
    let active = true;
    const check = async () => {
      for (const id of watchIds.split(",")) {
        const result = await client.getNpcImageJobs(id);
        if (!active || !result.ok) continue;
        const before = picturesRef.current[id];
        const jobs = result.data.jobs;
        if (KINDS.some((k) => isDrawing(before?.[k]) && jobs[k] && !isDrawing(jobs[k]))) patchRow(id, { envelope: undefined });
        setPictures((prev) => ({ ...prev, [id]: jobs }));
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), PICTURE_POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [client, watchIds]);

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const regenerate = async (row: Row) => {
    patchRow(row.id, { error: undefined });
    const others = rows.filter((r) => r.id !== row.id).map((r) => r.name);
    const result = await client.generateNpcs(
      {
        ...input,
        tiers: [row.tier],
        name: undefined,
        allowQuestions: false,
        replacing: { name: row.name, family: familyIdOf(row.envelope), others: others.length ? others : undefined },
      },
      csrfToken()
    );
    if (!result.ok) return patchRow(row.id, { error: describeNpcError(result) });
    patchRow(row.id, { regen: result.data.job });
  };

  const remove = async (row: Row) => {
    const ok = await confirmDialog({
      title: `Delete "${row.name}"?`,
      message: "The draft is removed from your bestiary. This can't be undone.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    const result = await client.deleteNpc(row.id, csrfToken());
    if (!result.ok) return patchRow(row.id, { error: describeNpcError(result) });
    setRows((prev) => prev.filter((r) => r.id !== row.id));
    onSaved();
  };

  if (!rows.length) return <p className="muted">All drafts from this request were deleted.</p>;

  return (
    <ul className="ai-gen-results">
      {rows.map((row) => {
        const expanded = open.has(row.id);
        const busy = isPending(row.regen);
        return (
          <li key={row.id} className={`ai-gen-row${expanded ? " open" : ""}`}>
            <div className="ai-gen-row-head">
              <button type="button" className="ai-gen-row-toggle" aria-expanded={expanded} onClick={() => toggle(row.id)}>
                <span className="ai-gen-chevron" aria-hidden="true">▸</span>
                <strong>{row.name}</strong>
                <span className="muted">Tier {row.tier} · {NPC_TYPE_LABELS[row.type]}</span>
              </button>
              <div className="inline wrap ai-gen-row-actions">
                <button type="button" className="ghost" disabled={busy} onClick={() => onOpen(row.id)}>Open</button>
                <button type="button" className="ghost" disabled={busy} onClick={() => void regenerate(row)}>
                  {busy ? "Regenerating…" : "Regenerate"}
                </button>
                <button type="button" className="ghost danger" disabled={busy} onClick={() => void remove(row)}>Delete</button>
              </div>
            </div>
            {busy ? <p className="muted ai-gen-row-note" aria-live="polite">Writing a new take at Tier {row.tier}; it replaces this one when it's ready.</p> : null}
            {row.error ? <p className="npc-error ai-gen-row-note">{row.error}</p> : null}
            {!busy && pictureNote(pictures[row.id]) ? (
              <p className="muted ai-gen-row-note" aria-live="polite">{pictureNote(pictures[row.id])}</p>
            ) : null}
            {row.notes.length ? (
              <ul className="muted ai-gen-row-note">{row.notes.map((n) => <li key={n}>Adjusted: {n}</li>)}</ul>
            ) : null}
            {expanded ? (
              <div className="ai-gen-row-body">
                {row.envelope ? (
                  <NpcStatBlock npc={row.envelope.record} gear={gear} />
                ) : (
                  <p className="muted">{row.envelope === null ? "Couldn't load this NPC." : "Loading…"}</p>
                )}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
