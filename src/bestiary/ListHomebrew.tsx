import { useEffect, useState } from "react";
import { HOMEBREW_KIND_LABEL, type HomebrewItem } from "@whisperspace/sdk/platform-client";
import { homebrewEntryPath } from "../catalog/catalogLinks";
import { alertDialog } from "../ui/dialogs";
import { csrfToken, describeNpcError, type PlatformClient } from "./client";

// A list's homebrew (gear, feats, encounters, handouts, loot tables…), under its NPCs in the bestiary. Others see only the shared
// entries; the owner can take entries out (they're added from the catalog pages and the module editor).


export function ListHomebrew({
  client,
  listId,
  owned,
  onOpen,
  onChanged,
}: {
  client: PlatformClient;
  listId: string;
  owned: boolean;
  onOpen: (path: string) => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<HomebrewItem[] | null>(null);
  useEffect(() => {
    let active = true;
    setItems(null);
    client.listHomebrew({ list: listId }).then((result) => {
      if (active) setItems(result.ok ? result.data.items : []);
    });
    return () => {
      active = false;
    };
  }, [client, listId]);

  const remove = async (item: HomebrewItem) => {
    const result = await client.removeHomebrewFromList(listId, item.id, csrfToken());
    if (!result.ok) return alertDialog({ title: "Couldn't remove it", message: describeNpcError(result) });
    setItems((prev) => prev?.filter((i) => i.id !== item.id) ?? prev);
    onChanged();
  };

  if (!items?.length) return null;
  return (
    <section className="list-homebrew" aria-label="Homebrew in this list">
      <h3>Homebrew</h3>
      <ul>
        {items.map((item) => {
          const path = homebrewEntryPath(item.kind, item.id);
          return (
            <li key={item.id}>
              <span className="tag-chip">{HOMEBREW_KIND_LABEL[item.kind] ?? item.kind}</span>
              {path ? (
                <a
                  href={path}
                  onClick={(e) => {
                    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    onOpen(path);
                  }}
                >
                  {item.name}
                </a>
              ) : (
                <span>{item.name}</span>
              )}
              <span className="muted">
                {item.visibility === "official" ? "Official" : item.owned ? (item.hidden ? "Yours · hidden by a moderator" : item.visibility === "private" ? "Yours · private" : "Yours") : item.author ? `by ${item.author}` : "Homebrew"}
              </span>
              {owned ? (
                <button type="button" className="link-button" onClick={() => void remove(item)}>Remove</button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {owned ? <p className="muted">Add more with Add to list… on the Gear, Feats, Encounters & handouts and Pregens pages.</p> : null}
    </section>
  );
}
