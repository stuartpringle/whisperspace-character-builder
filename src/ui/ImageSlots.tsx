import { useState } from "react";
import type { NpcImageKind } from "@whisperspace/sdk";
import { Menu, type MenuItem } from "./Menu";

// A portrait and a token, side by side: each shows its picture (or a placeholder), Upload… and a
// ⋯ menu (Remove, plus what the caller adds, e.g. AI drawing); uploaded tokens can be made round
// with a border. NPCs (bestiary/NpcImages) and characters (CharacterImages) both use it.

export const IMAGE_KINDS = ["portrait", "token"] as const;
export const IMAGE_KIND_LABEL: Record<NpcImageKind, string> = { portrait: "Portrait", token: "Token" };

export type ImageSlotExtras = {
  /** Shown when there's no picture ("Drawing…"); default "None yet". */
  empty?: string;
  /** Menu items before Remove. */
  menu?: Array<MenuItem | false | null | undefined>;
  /** A line under the slot (an AI job's progress). */
  status?: { kind: "error" | "ok" | "info"; text: string } | null;
};

export function ImageSlots({
  name,
  images,
  disabled = false,
  extras,
  onUpload,
  onRemove,
}: {
  /** Whose pictures, for the alt text. */
  name: string;
  images: Partial<Record<NpcImageKind, string>> | undefined;
  disabled?: boolean;
  extras?: Partial<Record<NpcImageKind, ImageSlotExtras>>;
  /** frame: make a token round with a border (always true for portraits). */
  onUpload: (kind: NpcImageKind, file: File, frame: boolean) => void;
  onRemove: (kind: NpcImageKind) => void;
}) {
  const [frameToken, setFrameToken] = useState(true);
  return (
    <div className="npc-image-slots">
      {IMAGE_KINDS.map((kind) => {
        const src = images?.[kind];
        const extra = extras?.[kind];
        const status = extra?.status;
        return (
          <div key={kind} className={`npc-image-slot ${kind}`}>
            <span className="npc-image-label">{IMAGE_KIND_LABEL[kind]}</span>
            {src ? (
              <img src={src} alt={`${name || "Unnamed"} ${kind}`} className={`npc-image-preview ${kind}`} />
            ) : (
              <div className={`npc-image-empty ${kind}`}>{extra?.empty ?? "None yet"}</div>
            )}
            <div className="inline npc-image-actions">
              <label className="ghost" title={kind === "portrait" ? "Up to 800px" : "Square, up to 512px"}>
                Upload…
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  disabled={disabled}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) onUpload(kind, file, kind !== "token" || frameToken);
                  }}
                />
              </label>
              <Menu
                label="⋯"
                ariaLabel={`More for the ${kind}`}
                buttonClassName="ghost icon-button"
                align="end"
                items={[...(extra?.menu ?? []), Boolean(src) && { label: "Remove", danger: true, disabled, onSelect: () => onRemove(kind) }]}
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
  );
}
