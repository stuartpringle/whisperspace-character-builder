import { useState } from "react";
import type { NpcImageKind, NpcRecordV1 } from "@whisperspace/sdk";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";
import { Menu } from "../ui/Menu";
import { HouseStyleEditor, describeImageJob, useNpcAiImages } from "./AiImages";

const KINDS = ["portrait", "token"] as const;
const KIND_LABEL: Record<NpcImageKind, string> = { portrait: "Portrait", token: "Token" };

type Props = {
  client: PlatformClient;
  /** The NPC as shown: its images, and (for admins) the stat block the AI description is drafted from. */
  npc: NpcRecordV1;
  /** The AI description drafted from the stat block (sdk buildNpcImagePrompt). */
  draftPrompt: string;
  isAdmin: boolean;
  /** Changes when the NPC is saved, so the faction look is read again. */
  savedAt: string;
  /** The stat block has unsaved changes (the faction look comes from the last save). */
  dirty?: boolean;
  disabled?: boolean;
  /** Called with the server's record whenever an image is uploaded, removed or drawn. */
  onImagesChanged: (record: NpcRecordV1) => void;
  /** Show the admin editor for the house style shared by every NPC. */
  showHouseStyle?: boolean;
};

/**
 * Portrait and token for a saved NPC: upload or remove, and for admins draw them with AI.
 * Used by the editor's last step and by the NPC's own page.
 */
export function NpcImagePanel({ client, npc, draftPrompt, isAdmin, savedAt, dirty = false, disabled = false, onImagesChanged, showHouseStyle = false }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "ok"; text: string } | null>(null);
  const [frameToken, setFrameToken] = useState(true);
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const promptText = (aiPrompt ?? draftPrompt).trim();
  const ai = useNpcAiImages({ client, npcId: npc.id, enabled: isAdmin, savedAt, onImagesChanged });
  const off = disabled || busy;

  const upload = async (kind: NpcImageKind, file: File | null | undefined) => {
    if (!file) return;
    setBusy(true);
    setMessage(null);
    const result = await client.uploadNpcImage(npc.id, kind, file, csrfToken(), { frame: kind !== "token" || frameToken });
    setBusy(false);
    if (!result.ok) return setMessage({ kind: "error", text: describeNpcError(result) });
    onImagesChanged(result.data.record);
    setMessage({ kind: "ok", text: `${KIND_LABEL[kind]} uploaded.` });
  };

  const remove = async (kind: NpcImageKind) => {
    setBusy(true);
    setMessage(null);
    const result = await client.deleteNpcImage(npc.id, kind, csrfToken());
    setBusy(false);
    if (!result.ok) return setMessage({ kind: "error", text: describeNpcError(result) });
    onImagesChanged(result.data.record);
  };

  const missing = KINDS.filter((kind) => !npc.images?.[kind]);
  const drawing = ai.isPending("portrait") || ai.isPending("token");

  return (
    <div className="stack npc-image-panel">
      {isAdmin && missing.length > 0 && (
        <div className="inline wrap">
          <button
            type="button"
            className="primary"
            disabled={off || drawing || ai.submitting !== null || promptText === ""}
            onClick={() => void ai.generateMissing(promptText)}
          >
            {drawing ? "Drawing…" : missing.length === 2 ? "Draw portrait and token with AI" : `Draw the ${missing[0]} with AI`}
          </button>
          <span className="muted npc-note">
            About {missing.length === 2 ? "2 minutes" : "a minute"}; {missing.length === 2 ? "the token is drawn from the portrait" : "matched to the other picture"}. You can leave this page.
          </span>
        </div>
      )}
      <div className="npc-image-slots">
        {KINDS.map((kind) => {
          const status = isAdmin ? describeImageJob(ai.jobs[kind]) : null;
          const src = npc.images?.[kind];
          return (
            <div key={kind} className={`npc-image-slot ${kind}`}>
              <span className="npc-image-label">{KIND_LABEL[kind]}</span>
              {src ? (
                <img src={src} alt={`${npc.name} ${kind}`} className={`npc-image-preview ${kind}`} />
              ) : (
                <div className={`npc-image-empty ${kind}`}>{ai.isPending(kind) ? "Drawing…" : "None yet"}</div>
              )}
              <div className="inline npc-image-actions">
                <label className="ghost" title={kind === "portrait" ? "Up to 800px" : "Square, up to 512px"}>
                  Upload…
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={off}
                    onChange={(e) => {
                      void upload(kind, e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <Menu
                  label="⋯"
                  ariaLabel={`More for the ${kind}`}
                  buttonClassName="ghost icon-button"
                  align="end"
                  items={[
                    isAdmin && {
                      label: ai.isPending(kind) ? "Generating…" : src ? "Regenerate with AI" : "Generate with AI",
                      hint: promptText === "" ? "Write an AI image description first" : "From the AI image description",
                      disabled: off || ai.submitting !== null || ai.isPending(kind) || promptText === "",
                      onSelect: () => void ai.generate(kind, promptText),
                    },
                    Boolean(src) && { label: "Remove", danger: true, disabled: off, onSelect: () => void remove(kind) },
                  ]}
                />
              </div>
              {kind === "token" && (
                <label className="npc-check">
                  <input type="checkbox" checked={frameToken} onChange={(e) => setFrameToken(e.target.checked)} />
                  Make uploads round with a border
                </label>
              )}
              {status && <p className={status.kind === "error" ? "npc-error" : status.kind === "ok" ? "npc-ok" : "muted"}>{status.text}</p>}
            </div>
          );
        })}
      </div>
      {message && <p className={message.kind === "error" ? "npc-error" : "npc-ok"}>{message.text}</p>}
      {isAdmin && (
        <details className="npc-ai-image">
          <summary>AI image description</summary>
          <div className="stack">
            <textarea aria-label="AI image description" value={aiPrompt ?? draftPrompt} maxLength={2000} onChange={(e) => setAiPrompt(e.target.value)} />
            <p className="muted npc-note">
              {aiPrompt === null ? "Drafted from the stat block; edit it before generating." : "Edited."} The art style, setting
              {ai.factionLook ? `, the ${ai.factionLook} faction look` : ""} and framing are added for you
              {dirty ? " (faction from the last save)." : "."}
            </p>
            {aiPrompt !== null && aiPrompt !== draftPrompt && (
              <div className="inline wrap">
                <button type="button" className="ghost" onClick={() => setAiPrompt(null)}>Redraft from the stat block</button>
              </div>
            )}
          </div>
        </details>
      )}
      {ai.error && <p className="npc-error">{ai.error}</p>}
      {isAdmin && showHouseStyle && <HouseStyleEditor client={client} />}
    </div>
  );
}
