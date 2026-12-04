import { useCallback, useEffect, useRef, useState } from "react";
import type { NpcImageJob, NpcImageKind, NpcRecordV1 } from "@whisperspace/sdk";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";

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
  /** Called with the server's record after a generated image is stored. */
  onImagesChanged: (record: NpcRecordV1) => void;
};

export function useNpcAiImages({ client, npcId, enabled, onImagesChanged }: Options) {
  const [jobs, setJobs] = useState<Partial<Record<NpcImageKind, NpcImageJob>>>({});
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
    if (finished) {
      const npc = await client.getNpc(npcId);
      if (npc.ok) onChanged.current(npc.data.record);
    }
  }, [client, enabled, npcId]);

  // Load once (picks up jobs started before a reload), then poll while one is pending.
  useEffect(() => {
    void refresh();
  }, [refresh]);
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

  return { jobs, error, submitting, generate, isPending: (kind: NpcImageKind) => isPending(jobs[kind]) };
}

/** Admin editor for the house art style put in front of every generated image. */
export function HouseStyleEditor({ client }: { client: PlatformClient }) {
  const [style, setStyle] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const [fallback, setFallback] = useState("");
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (style !== null) return;
    const result = await client.getNpcImageStyle();
    if (!result.ok) {
      setMessage({ kind: "error", text: describeNpcError(result) });
      return;
    }
    setStyle(result.data.style);
    setSaved(result.data.style);
    setFallback(result.data.default);
  };

  const save = async (value: string) => {
    setBusy(true);
    setMessage(null);
    const result = await client.setNpcImageStyle(value, csrfToken());
    setBusy(false);
    if (!result.ok) {
      setMessage({ kind: "error", text: describeNpcError(result) });
      return;
    }
    setStyle(result.data.style);
    setSaved(result.data.style);
    setMessage({ kind: "ok", text: "House style saved. It applies to images generated from now on." });
  };

  return (
    <details onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) void load(); }}>
      <summary>House art style (all NPCs)</summary>
      <div className="stack">
        <p className="muted npc-note">Put in front of every generated image so the bestiary looks like a set.</p>
        {style === null ? (
          <p className="muted">{message?.text ?? "Loading…"}</p>
        ) : (
          <>
            <textarea value={style} maxLength={1000} onChange={(e) => setStyle(e.target.value)} />
            <div className="inline wrap">
              <button type="button" className="ghost" disabled={busy || style.trim() === saved} onClick={() => void save(style.trim())}>
                Save style
              </button>
              <button type="button" className="ghost" disabled={busy || saved === fallback} onClick={() => void save("")}>
                Reset to default
              </button>
            </div>
            {message && <p className={message.kind === "error" ? "npc-error" : "npc-ok"}>{message.text}</p>}
          </>
        )}
      </div>
    </details>
  );
}
