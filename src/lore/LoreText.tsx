// Lore links in a campaign's or a module's text: [[Lore name]] or [[Lore name|shown text]] opens that
// entry. A link to an entry the reader can't see (not written yet, or not shown to players) reads as plain
// words, marked for whoever writes it.
import { createContext, useContext, useState, type ReactNode } from "react";
import { findLore, loreLinkParts, type LoreEntry } from "@whisperspace/sdk/platform-client";
import { Modal } from "../ui/Modal";

type LoreContext = { lore: LoreEntry[]; author: boolean; open: (entry: LoreEntry) => void };
const Lore = createContext<LoreContext>({ lore: [], author: false, open: () => undefined });

/**
 * The lore links inside it open entries from `lore` in a dialog. `author`: links to nothing are marked;
 * `note`: a line about an open entry (who may read it).
 */
export function LoreProvider({ lore, author, note, children }: { lore: LoreEntry[]; author: boolean; note?: (entry: LoreEntry) => string | null; children: ReactNode }) {
  const [open, setOpen] = useState<LoreEntry | null>(null);
  const about = open ? note?.(open) : null;
  return (
    <Lore.Provider value={{ lore, author, open: setOpen }}>
      {children}
      {open ? (
        <Modal title={open.name} onClose={() => setOpen(null)}>
          {about ? <p className="muted">{about}</p> : null}
          {open.text ? <LoreText text={open.text} /> : <p className="muted">Nothing written yet.</p>}
        </Modal>
      ) : null}
    </Lore.Provider>
  );
}

/** One link: a button that opens its entry, or its words. */
export function LoreLink({ name, words }: { name: string; words: string }) {
  const { lore, author, open } = useContext(Lore);
  const entry = findLore(lore, name);
  if (entry) return <button type="button" className="link-button lore-link" onClick={() => open(entry)}>{words}</button>;
  return author ? <span className="lore-link-missing" title={`No lore entry named "${name}" yet (add it under Lore)`}>{words}</span> : <>{words}</>;
}

/** Text with its lore links as buttons. */
export function LoreText({ text, className = "pre-wrap", as: Tag = "p" }: { text: string; className?: string; as?: "p" | "span" | "div" }) {
  return <Tag className={className}>{loreLinkParts(text).map((part, i) => (typeof part === "string" ? part : <LoreLink key={i} name={part.name} words={part.label} />))}</Tag>;
}
