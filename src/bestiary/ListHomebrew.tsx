import { useEffect, useState } from "react";
import { HOMEBREW_KIND_LABEL, type HomebrewItem } from "@whisperspace/sdk/platform-client";
import { homebrewEntryPath } from "../catalog/catalogLinks";
import { officialEntryName, type OfficialEntry } from "../catalog/officialEntries";
import { parseOfficialKey } from "@whisperspace/sdk";
import { alertDialog } from "../ui/dialogs";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";

// A list's homebrew (gear, feats, encounters, handouts, loot tables…) and official rules entries,
// under its NPCs in the bestiary. Others see only the shared entries; the owner can take entries
// out (they're added from the catalog pages and the module editor).


const NO_ENTRIES = new Map<string, OfficialEntry>();

export function ListHomebrew({
  client,
  listId,
  official,
  officialEntries,
  owned,
  gm,
  onShowGm,
  onOpen,
  onChanged,
}: {
  client: PlatformClient;
  listId: string;
  /** The list's official entries' keys. */
  official: string[];
  officialEntries?: Map<string, OfficialEntry>;
  owned: boolean;
  /** With modules-only entries of someone else's module. */
  gm: boolean;
  onShowGm: () => void;
  onOpen: (path: string) => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<HomebrewItem[] | null>(null);
  const [kept, setKept] = useState(0);
  useEffect(() => {
    let active = true;
    setItems(null);
    client.listHomebrew({ list: listId, gm }).then((result) => {
      if (!active) return;
      setItems(result.ok ? result.data.items : []);
      setKept(result.ok ? result.data.gmHidden ?? 0 : 0);
    });
    return () => {
      active = false;
    };
  }, [client, listId, gm]);

  const remove = async (item: HomebrewItem) => {
    const result = await client.removeHomebrewFromList(listId, item.id, csrfToken());
    if (!result.ok) return alertDialog({ title: "Couldn't remove it", message: describeNpcError(result) });
    setItems((prev) => prev?.filter((i) => i.id !== item.id) ?? prev);
    onChanged();
  };
  const removeOfficial = async (key: string) => {
    const result = await client.removeOfficialFromList(listId, key, csrfToken());
    if (!result.ok) return alertDialog({ title: "Couldn't remove it", message: describeNpcError(result) });
    onChanged();
  };
  const openLink = (path: string, name: string) => (
    <a
      href={path}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen(path);
      }}
    >
      {name}
    </a>
  );
  const entries = officialEntries ?? NO_ENTRIES;
  const officialRows = official
    .map((key) => ({ key, kind: parseOfficialKey(key)?.kind, entry: entries.get(key), name: officialEntryName(entries, key) }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const keptNote = kept ? (
    <p className="muted list-hidden-note">
      {kept === 1 ? "1 homebrew entry is" : `${kept} homebrew entries are`} for GMs: spoilers if you're playing it. <button type="button" className="link-button" onClick={onShowGm}>Show GM content</button>
    </p>
  ) : null;
  if (!items?.length && !officialRows.length) return keptNote;
  return (
    <section className="list-homebrew" aria-label="Gear and feats in this list">
      <h3>{items?.length ? (officialRows.length ? "Gear and feats" : "Homebrew") : "Rules entries"}</h3>
      {keptNote}
      <ul>
        {officialRows.map(({ key, kind, entry, name }) => (
          <li key={key}>
            <span className="tag-chip">{kind ? HOMEBREW_KIND_LABEL[kind] : "Entry"}</span>
            {entry?.path ? openLink(entry.path, name) : <span>{name}</span>}
            <span className="muted">{entry ? "Core rules" : "Core rules · no longer in the rules"}</span>
            {owned ? (
              <button type="button" className="link-button" onClick={() => void removeOfficial(key)}>Remove</button>
            ) : null}
          </li>
        ))}
        {(items ?? []).map((item) => {
          const path = homebrewEntryPath(item.kind, item.id);
          return (
            <li key={item.id}>
              <span className="tag-chip">{HOMEBREW_KIND_LABEL[item.kind] ?? item.kind}</span>
              {path ? openLink(path, item.name) : <span>{item.name}</span>}
              <span className="muted">
                {item.visibility === "official" ? "Official" : item.owned ? (item.hidden ? "Yours · hidden by a moderator" : item.visibility === "private" ? "Yours · private" : item.visibility === "module" ? "Yours · modules only" : "Yours") : item.author ? `by ${item.author}` : "Homebrew"}
              </span>
              {owned ? (
                <button type="button" className="link-button" onClick={() => void remove(item)}>Remove</button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {owned ? <p className="muted">Add more with Add to list… on the Gear, Feats, Encounters, Handouts and Pregens pages.</p> : null}
    </section>
  );
}
