import { useEffect, useRef, useState } from "react";
import {
  NPC_TIERS,
  NPC_TIER_RULES,
  NPC_TYPES,
  NPC_TYPE_LABELS,
  type NpcGearData,
  type NpcGenerateInput,
  type NpcGenerateJob,
  type NpcGenerateNaming,
  type NpcGenerateQuestion,
  type NpcGenerateRole,
  type NpcTier,
  type NpcType,
} from "@whisperspace/sdk";
import type { NpcList } from "@whisperspace/sdk/platform-client";
import { Modal } from "../ui/Modal";
import { useChangedSince, useGuardedClose } from "../ui/useGuardedClose";
import { AiResults } from "./AiResults";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";

// Admin-only AI stat blocks. The API queues a request; the worker on the server writes it
// with Codex (usually under a minute), checks it against the rules and saves the NPCs as
// private drafts. The model may first ask up to five optional questions.

const POLL_MS = 3000;

type Form = {
  type: NpcType | "random";
  tiers: NpcTier[];
  description: string;
  allowQuestions: boolean;
  role: NpcGenerateRole;
  naming: NpcGenerateNaming;
  whisperTouched: "auto" | "yes" | "no";
  faction: string;
  name: string;
  /** "" = no list. */
  listId: string;
  autoImages: boolean;
};

const EMPTY_FORM: Form = {
  type: "random",
  tiers: [],
  description: "",
  allowQuestions: false,
  role: "auto",
  naming: "auto",
  whisperTouched: "auto",
  faction: "",
  name: "",
  listId: "",
  autoImages: false,
};

function inputFromForm(form: Form): NpcGenerateInput {
  return {
    type: form.type,
    tiers: form.tiers,
    description: form.description.trim() || undefined,
    allowQuestions: form.allowQuestions,
    role: form.role,
    naming: form.naming,
    whisperTouched: form.whisperTouched === "auto" ? null : form.whisperTouched === "yes",
    faction: form.faction.trim() || undefined,
    name: form.tiers.length <= 1 ? form.name.trim() || undefined : undefined,
    listId: form.listId || undefined,
    autoImages: form.autoImages || undefined,
  };
}

function pendingText(job: NpcGenerateJob): string {
  if (job.status === "queued" && job.error && Date.parse(job.notBefore) > Date.now()) {
    const at = new Date(Date.parse(job.notBefore)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `Waiting to retry at ${at} (${job.error})`;
  }
  return job.status === "queued" ? "Queued: the AI starts within a few seconds…" : "Writing the stat block… (usually under a minute)";
}

type Props = {
  client: PlatformClient;
  gear: NpcGearData;
  onClose: () => void;
  /** Called when drafts were saved, so the list can refresh. */
  onSaved: () => void;
  onOpen: (id: string) => void;
  /** Your NPC lists; the drafts can go straight into one. */
  lists: NpcList[];
  /** The list open in the bestiary, picked by default. */
  defaultListId: string | null;
};

/** The Generate with AI dialog: request, optional questions, then the saved drafts. */
export function AiGenerateDialog({ client, gear, onClose, onSaved, onOpen, lists, defaultListId }: Props) {
  const [form, setForm] = useState<Form>(() => ({ ...EMPTY_FORM, listId: lists.some((l) => l.id === defaultListId) ? defaultListId! : "" }));
  const [job, setJob] = useState<NpcGenerateJob | null>(null);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [lastInput, setLastInput] = useState<NpcGenerateInput | null>(null);
  const savedFor = useRef("");
  const patch = (next: Partial<Form>) => setForm((prev) => ({ ...prev, ...next }));
  const pending = job?.status === "queued" || job?.status === "running";

  const submit = async (input: NpcGenerateInput) => {
    setError("");
    setLastInput(input);
    const result = await client.generateNpcs(input, csrfToken());
    if (!result.ok) {
      setError(result.error === "admin_required" ? "Only admins can generate NPCs." : describeNpcError(result));
      return;
    }
    setAnswers({});
    setJob(result.data.job);
  };

  useEffect(() => {
    if (!job || !pending) return;
    const timer = window.setInterval(async () => {
      const result = await client.getNpcGenerateJob(job.id);
      if (result.ok) setJob(result.data.job);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [client, job, pending]);

  useEffect(() => {
    if (job?.status === "done" && job.result?.kind === "npcs" && savedFor.current !== job.id) {
      savedFor.current = job.id;
      onSaved();
    }
  }, [job, onSaved]);

  const answerQuestions = (questions: NpcGenerateQuestion[], skip: boolean) => {
    if (!lastInput) return;
    void submit({
      ...lastInput,
      allowQuestions: false,
      answers: questions.map((q) => ({ id: q.id, question: q.question, answer: skip ? "" : (answers[q.id] ?? "").trim() })),
    });
  };

  const toggleTier = (tier: NpcTier) =>
    patch({ tiers: form.tiers.includes(tier) ? form.tiers.filter((t) => t !== tier) : [...form.tiers, tier].sort() });

  // Unsent work (the request being written, or answers being typed) asks before the dialog closes.
  const formChanged = useChangedSince(JSON.stringify(form));
  const answering = job?.status === "done" && job.result?.kind === "questions" && Object.values(answers).some((a) => a.trim());
  const guardedClose = useGuardedClose(job ? !!answering : formChanged, onClose, "Close without generating? What you've written is lost.");

  let body: JSX.Element;
  if (job && pending) {
    body = (
      <div className="stack" aria-live="polite">
        <p>{pendingText(job)}</p>
        <p className="muted">You can close this; the drafts still appear in your bestiary when they're done.</p>
      </div>
    );
  } else if (job?.status === "failed") {
    body = (
      <div className="stack">
        <p className="npc-error">Generation failed: {job.error ?? "unknown error"}</p>
        <div className="inline wrap">
          <button type="button" className="primary" onClick={() => lastInput && void submit(lastInput)}>Try again</button>
          <button type="button" className="ghost" onClick={() => setJob(null)}>Change the request</button>
        </div>
      </div>
    );
  } else if (job?.status === "done" && job.result?.kind === "questions") {
    const questions = job.result.questions;
    body = (
      <div className="stack">
        <p className="muted">
          A few optional questions. Leave any blank and the AI uses the assumption shown.
        </p>
        {questions.map((q) => (
          <div key={q.id}>
            <label htmlFor={`ai-q-${q.id}`}>{q.question}</label>
            {q.kind === "text" ? (
              <input id={`ai-q-${q.id}`} value={answers[q.id] ?? ""} placeholder="Leave blank to use the assumption"
                onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))} />
            ) : (
              <select id={`ai-q-${q.id}`} value={answers[q.id] ?? ""} onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}>
                <option value="">No preference</option>
                {(q.kind === "yesno" ? ["Yes", "No"] : q.options).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
            {q.assumption ? <p className="muted">Assuming: {q.assumption}</p> : null}
          </div>
        ))}
        {error && <p className="npc-error">{error}</p>}
        <div className="inline wrap">
          <button type="button" className="primary" onClick={() => answerQuestions(questions, false)}>Build with these answers</button>
          <button type="button" className="ghost" onClick={() => answerQuestions(questions, true)}>Skip, just build it</button>
        </div>
      </div>
    );
  } else if (job?.status === "done" && job.result?.kind === "npcs" && lastInput) {
    const result = job.result;
    body = (
      <div className="stack">
        <p>
          Saved {result.npcs.length === 1 ? "a private draft" : `${result.npcs.length} private drafts`}. Check{" "}
          {result.npcs.length === 1 ? "it" : "them"} before use.
        </p>
        {result.notes.length ? <ul className="muted">{result.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
        <AiResults key={job.id} client={client} gear={gear} npcs={result.npcs} input={lastInput} onSaved={onSaved} onOpen={onOpen} />
        {error && <p className="npc-error">{error}</p>}
        <div className="inline wrap">
          <button type="button" className="ghost" onClick={() => void submit({ ...lastInput, allowQuestions: false })}>
            Regenerate all
          </button>
          <button type="button" className="ghost" onClick={() => { setJob(null); setForm({ ...EMPTY_FORM, listId: form.listId, autoImages: form.autoImages, allowQuestions: form.allowQuestions }); }}>New request</button>
          <button type="button" className="primary" onClick={onClose}>Done</button>
        </div>
      </div>
    );
  } else {
    body = (
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void submit(inputFromForm(form)); }}>
        <div>
          <label htmlFor="ai-description">What should it be? (optional)</label>
          <textarea id="ai-description" rows={4} value={form.description} maxLength={2000} autoFocus
            placeholder="Leave empty for a surprise. E.g. a dock gang that smuggles nanite cultures off Ceres Station."
            onChange={(e) => patch({ description: e.target.value })} />
        </div>
        <div className="grid two">
          <div>
            <label htmlFor="ai-type">Type</label>
            <select id="ai-type" value={form.type} onChange={(e) => patch({ type: e.target.value as Form["type"] })}>
              <option value="random">Random</option>
              {NPC_TYPES.map((t) => <option key={t} value={t}>{NPC_TYPE_LABELS[t]}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="ai-naming">Names</label>
            <select id="ai-naming" value={form.naming} onChange={(e) => patch({ naming: e.target.value as NpcGenerateNaming })}>
              <option value="auto" title="Generic grunts, named leaders">AI decides</option>
              <option value="named">Named individuals</option>
              <option value="generic" title="E.g. Claims Authority Thug">Generic types</option>
            </select>
          </div>
          <div>
            <label htmlFor="ai-list">Add to list</label>
            <select id="ai-list" value={form.listId} onChange={(e) => patch({ listId: e.target.value })}>
              <option value="">No list</option>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>
          <fieldset className="ai-gen-tiers">
            <legend>Tiers</legend>
            <div className="inline wrap">
              {NPC_TIERS.map((t) => (
                <label key={t} className="npc-check" title={NPC_TIER_RULES[t].typical}>
                  <input type="checkbox" checked={form.tiers.includes(t)} onChange={() => toggleTier(t)} /> {t}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <p className="muted">
          {form.tiers.length > 1
            ? `One NPC per tier: a family of ${form.tiers.length} variations on the same theme.`
            : form.tiers.length === 1
              ? `One Tier ${form.tiers[0]} NPC (${NPC_TIER_RULES[form.tiers[0]].typical.toLowerCase()}).`
              : "No tier ticked: the AI picks one. Tick several for a family of variations."}
        </p>
        <label className="npc-check">
          <input type="checkbox" checked={form.allowQuestions} onChange={(e) => patch({ allowQuestions: e.target.checked })} />
          Ask me a few questions first (answering is optional)
        </label>
        <label className="npc-check">
          <input type="checkbox" checked={form.autoImages} onChange={(e) => patch({ autoImages: e.target.checked })} />
          Also draw a portrait and token for each (about 2 minutes more per NPC)
        </label>
        <details>
          <summary>More options</summary>
          <div className="stack" style={{ marginTop: 10 }}>
            <div className="grid two">
              <div>
                <label htmlFor="ai-role">Role</label>
                <select id="ai-role" value={form.role} onChange={(e) => patch({ role: e.target.value as NpcGenerateRole })}>
                  <option value="auto">AI decides</option>
                  <option value="combat">Combatant</option>
                  <option value="noncombat">Not a combatant</option>
                </select>
              </div>
              <div>
                <label htmlFor="ai-whisper">Whisper-touched</label>
                <select id="ai-whisper" value={form.whisperTouched} onChange={(e) => patch({ whisperTouched: e.target.value as Form["whisperTouched"] })}>
                  <option value="auto">AI decides</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
              <div>
                <label htmlFor="ai-faction">Faction</label>
                <input id="ai-faction" value={form.faction} maxLength={120} onChange={(e) => patch({ faction: e.target.value })} />
              </div>
              {form.tiers.length <= 1 ? (
                <div>
                  <label htmlFor="ai-name">Name</label>
                  <input id="ai-name" value={form.name} maxLength={120} onChange={(e) => patch({ name: e.target.value })} />
                </div>
              ) : null}
            </div>
          </div>
        </details>
        {error && <p className="npc-error">{error}</p>}
        <div className="inline wrap">
          <button type="submit" className="primary">Generate</button>
        </div>
      </form>
    );
  }

  return (
    <Modal title="Generate NPCs with AI" onClose={() => void guardedClose()} cardClassName="ai-gen-card">
      {body}
    </Modal>
  );
}
