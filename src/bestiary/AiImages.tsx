import { useCallback, useEffect, useRef, useState } from "react";
import type { NpcImageFactionNote, NpcImageJob, NpcImageKind, NpcImageStyle, NpcImageStyleUpdate, NpcRecordV1 } from "@whisperspace/sdk";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { confirmDialog } from "../ui/dialogs";

// Admin-only AI generation of NPC portraits and tokens. The API queues a job;
// a worker on the server draws it with Codex (about a minute) and stores it
// like an upload. The editor polls the job and picks up the new image.

const POLL_MS = 4000;

function isPending(job: NpcImageJob | undefined): boolean {
  return job?.status === "queued" || job?.status === "running";
}

function generationError(result: Parameters<typeof describeNpcError>[0]): string {
  return result.error === "admin_required" ? "Only admins can generate images." : describeNpcError(result);
}

/** A short line describing a job's state for the image slot. */
export function describeImageJob(job: NpcImageJob | undefined): { kind: "error" | "ok" | "info"; text: string } | null {
  if (!job) return null;
  switch (job.status) {
    case "queued": {
      const waitUntil = Date.parse(job.notBefore);
      if (job.error && waitUntil > Date.now()) {
        const at = new Date(waitUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return { kind: "info", text: `Waiting to retry at ${at} (${job.error})` };
      }
      return { kind: "info", text: "Queued — the picture starts within a few seconds…" };
    }
    case "running":
      return { kind: "info", text: "Drawing… this takes about a minute." };
    case "failed":
      return { kind: "error", text: `Generation failed: ${job.error ?? "unknown error"}` };
    default:
      return null;
  }
}

type Options = {
  client: PlatformClient;
  /** null until the NPC has been saved. */
  npcId: string | null;
  enabled: boolean;
  /** The saved record's timestamp: the faction match is re-read after each save. */
  savedAt: string;
  /** Called with the server's record after a generated image is stored. */
  onImagesChanged: (record: NpcRecordV1) => void;
};

export function useNpcAiImages({ client, npcId, enabled, savedAt, onImagesChanged }: Options) {
  const [jobs, setJobs] = useState<Partial<Record<NpcImageKind, NpcImageJob>>>({});
  const [factionLook, setFactionLook] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<NpcImageKind | null>(null);
  const previous = useRef<Partial<Record<NpcImageKind, NpcImageJob>>>({});
  const onChanged = useRef(onImagesChanged);
  onChanged.current = onImagesChanged;

  const refresh = useCallback(async () => {
    if (!enabled || !npcId) return;
    const result = await client.getNpcImageJobs(npcId);
    if (!result.ok) return;
    const next = result.data.jobs;
    const finished = (["portrait", "token"] as const).some(
      (kind) => next[kind]?.status === "done" && isPending(previous.current[kind]) && next[kind]?.id === previous.current[kind]?.id,
    );
    previous.current = next;
    setJobs(next);
    setFactionLook(result.data.factionLook);
    if (finished) {
      const npc = await client.getNpc(npcId);
      if (npc.ok) onChanged.current(npc.data.record);
    }
  }, [client, enabled, npcId]);

  // Load once (picks up jobs started before a reload), then poll while one is pending.
  useEffect(() => {
    void refresh();
  }, [refresh, savedAt]);
  const anyPending = isPending(jobs.portrait) || isPending(jobs.token);
  useEffect(() => {
    if (!anyPending) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [anyPending, refresh]);

  const generate = async (kind: NpcImageKind, prompt: string) => {
    if (!npcId) return;
    setSubmitting(kind);
    setError(null);
    const result = await client.generateNpcImage(npcId, kind, prompt, csrfToken());
    setSubmitting(null);
    if (!result.ok) {
      setError(generationError(result));
      return;
    }
    previous.current = { ...previous.current, [kind]: result.data.job };
    setJobs((prev) => ({ ...prev, [kind]: result.data.job }));
  };

  /** Draws whatever the NPC lacks: a portrait then a token from it, or the one picture missing. */
  const generateMissing = async (prompt: string) => {
    if (!npcId) return;
    setSubmitting("portrait");
    setError(null);
    const result = await client.generateMissingNpcImages(npcId, prompt, csrfToken());
    setSubmitting(null);
    if (!result.ok) {
      setError(generationError(result));
      return;
    }
    const started = Object.fromEntries(result.data.jobs.map((job) => [job.kind, job]));
    previous.current = { ...previous.current, ...started };
    setJobs((prev) => ({ ...prev, ...started }));
  };

  return { jobs, factionLook, error, submitting, generate, generateMissing, isPending: (kind: NpcImageKind) => isPending(jobs[kind]) };
}

type FactionDraft = { name: string; aliases: string; notes: string };

const toDrafts = (factions: NpcImageFactionNote[]): FactionDraft[] =>
  factions.map((f) => ({ name: f.name, aliases: (f.aliases ?? []).join(", "), notes: f.notes }));
const fromDrafts = (drafts: FactionDraft[]): NpcImageFactionNote[] =>
  drafts.map((d) => ({
    name: d.name.trim(),
    aliases: d.aliases.split(",").map((a) => a.trim()).filter(Boolean),
    notes: d.notes.trim(),
  }));

/**
 * Admin editor for the text put in front of every generated image: the house art style,
 * the setting primer and the per-faction visual notes. Shared by all NPCs.
 */
export function HouseStyleEditor({ client }: { client: PlatformClient }) {
  const [guide, setGuide] = useState<NpcImageStyle | null>(null);
  const [style, setStyle] = useState("");
  const [setting, setSetting] = useState("");
  const [factions, setFactions] = useState<FactionDraft[]>([]);
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const apply = (next: NpcImageStyle) => {
    setGuide(next);
    setStyle(next.style);
    setSetting(next.setting);
    setFactions(toDrafts(next.factions));
  };

  const load = async () => {
    if (guide) return;
    const result = await client.getNpcImageStyle();
    if (!result.ok) {
      setMessage({ kind: "error", text: describeNpcError(result) });
      return;
    }
    apply(result.data);
  };

  const save = async (update: NpcImageStyleUpdate, text: string) => {
    setBusy(true);
    setMessage(null);
    const result = await client.setNpcImageStyle(update, csrfToken());
    setBusy(false);
    if (!result.ok) {
      setMessage({ kind: "error", text: describeNpcError(result) });
      return;
    }
    apply(result.data);
    setMessage({ kind: "ok", text });
  };

  const factionsChanged = guide !== null && JSON.stringify(fromDrafts(factions)) !== JSON.stringify(fromDrafts(toDrafts(guide.factions)));
  const factionsAreDefault = guide !== null && JSON.stringify(fromDrafts(toDrafts(guide.factions))) === JSON.stringify(fromDrafts(toDrafts(guide.defaultFactions)));
  const setFaction = (i: number, change: Partial<FactionDraft>) =>
    setFactions((prev) => prev.map((f, j) => (j === i ? { ...f, ...change } : f)));

  return (
    <details onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) void load(); }}>
      <summary>Image style, setting and faction looks (all NPCs)</summary>
      <div className="stack">
        <p className="muted npc-note">
          Put in front of every generated image so the bestiary looks like a set. Changes apply to images generated from now on.
        </p>
        {!guide ? (
          <p className="muted">{message?.text ?? "Loading…"}</p>
        ) : (
          <>
            <div className="npc-field">
              <label>House art style</label>
              <textarea value={style} maxLength={1000} onChange={(e) => setStyle(e.target.value)} />
              <div className="inline wrap">
                <button type="button" className="ghost" disabled={busy || style.trim() === guide.style} onClick={() => void save({ style: style.trim() }, "Art style saved.")}>
                  Save style
                </button>
                <button type="button" className="ghost" disabled={busy || guide.style === guide.default} onClick={() => void save({ style: "" }, "Art style reset.")}>
                  Reset to default
                </button>
              </div>
            </div>
            <div className="npc-field">
              <label>Setting</label>
              <textarea value={setting} maxLength={1500} onChange={(e) => setSetting(e.target.value)} />
              <div className="inline wrap">
                <button type="button" className="ghost" disabled={busy || setting.trim() === guide.setting} onClick={() => void save({ setting: setting.trim() }, "Setting saved.")}>
                  Save setting
                </button>
                <button type="button" className="ghost" disabled={busy || guide.setting === guide.defaultSetting} onClick={() => void save({ setting: "" }, "Setting reset.")}>
                  Reset to default
                </button>
              </div>
            </div>
            <div className="npc-field">
              <label>Faction looks</label>
              <p className="muted npc-note">
                Added when an NPC's faction contains the name or an alias as whole words (case doesn't matter; the longest match wins).
              </p>
              {factions.map((f, i) => (
                <div key={i} className="npc-row-card">
                  <div className="grid two">
                    <input value={f.name} placeholder="Faction name" maxLength={80} onChange={(e) => setFaction(i, { name: e.target.value })} />
                    <input value={f.aliases} placeholder="Aliases, comma separated" onChange={(e) => setFaction(i, { aliases: e.target.value })} />
                  </div>
                  <textarea value={f.notes} placeholder="What members and their gear look like" maxLength={600} onChange={(e) => setFaction(i, { notes: e.target.value })} />
                  <div className="npc-row-foot">
                    <span />
                    <button type="button" className="ghost danger" onClick={() => setFactions((prev) => prev.filter((_, j) => j !== i))}>
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              <div className="inline wrap">
                <button type="button" className="ghost" onClick={() => setFactions((prev) => [...prev, { name: "", aliases: "", notes: "" }])}>
                  Add faction
                </button>
                <button type="button" className="ghost" disabled={busy || !factionsChanged} onClick={() => void save({ factions: fromDrafts(factions) }, "Faction looks saved.")}>
                  Save faction looks
                </button>
                <button
                  type="button"
                  className="ghost"
                  disabled={busy || factionsAreDefault}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: "Reset faction looks?",
                      message: "All faction looks are replaced with the built-in defaults.",
                      confirmLabel: "Reset",
                      danger: true,
                    });
                    if (ok) void save({ factions: null }, "Faction looks reset.");
                  }}
                >
                  Reset to defaults
                </button>
              </div>
            </div>
            {message && <p className={message.kind === "error" ? "npc-error" : "npc-ok"}>{message.text}</p>}
          </>
        )}
      </div>
    </details>
  );
}
