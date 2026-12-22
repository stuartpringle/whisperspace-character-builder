// Lore links in campaign text: [[Lore name]] or [[Lore name|shown text]] opens that lore entry.
// A link to an entry the reader can't see (not written yet, or not shown to players) reads as plain
// words, marked for the GM.
import { createContext, useContext, useState, type ReactNode } from "react";
import { findCampaignLore, loreLinkParts, type CampaignLore } from "@whisperspace/sdk/platform-client";
import { Modal } from "../ui/Modal";

type LoreContext = { lore: CampaignLore[]; gm: boolean; open: (entry: CampaignLore) => void };
const Lore = createContext<LoreContext>({ lore: [], gm: false, open: () => undefined });

/** The lore links inside it open entries from `lore` in a dialog. */
export function LoreProvider({ lore, gm, children }: { lore: CampaignLore[]; gm: boolean; children: ReactNode }) {
  const [open, setOpen] = useState<CampaignLore | null>(null);
  return (
    <Lore.Provider value={{ lore, gm, open: setOpen }}>
      {children}
      {open ? (
        <Modal title={open.name} onClose={() => setOpen(null)}>
          {gm && !open.shown ? <p className="muted">Players don't see this entry.</p> : null}
          {open.text ? <LoreText text={open.text} /> : <p className="muted">Nothing written yet.</p>}
        </Modal>
      ) : null}
    </Lore.Provider>
  );
}

/** Text with its lore links as buttons. */
export function LoreText({ text, className = "pre-wrap", as: Tag = "p" }: { text: string; className?: string; as?: "p" | "span" | "div" }) {
  const { lore, gm, open } = useContext(Lore);
  return (
    <Tag className={className}>
      {loreLinkParts(text).map((part, i) => {
        if (typeof part === "string") return part;
        const entry = findCampaignLore(lore, part.name);
        if (entry) return <button key={i} type="button" className="link-button lore-link" onClick={() => open(entry)}>{part.label}</button>;
        return gm ? <span key={i} className="lore-link-missing" title={`No lore entry named "${part.name}" yet (add it under Lore)`}>{part.label}</span> : part.label;
      })}
    </Tag>
  );
}

/** Names linked from the texts that have no lore entry yet (for the GM), each once. */
export function missingLore(texts: Array<string | undefined>, lore: CampaignLore[]): string[] {
  const out = new Map<string, string>();
  for (const text of texts) {
    for (const part of loreLinkParts(text ?? "")) {
      if (typeof part !== "string" && !findCampaignLore(lore, part.name)) out.set(part.name.toLowerCase(), part.name);
    }
  }
  return [...out.values()];
}
