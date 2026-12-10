import { useEffect, useState } from "react";
import { fetchCharacter, listCharacters, type CharacterSummary } from "../platform/characterApi";
import type { CharacterSheet } from "../model/character";

/** A character as a pregen keeps it: the saved record, without the owner's own groups (tags). */
export function pregenSnapshot(record: CharacterSheet): Record<string, unknown> {
  const { tags: _tags, ...rest } = record as CharacterSheet & { tags?: unknown };
  return rest as Record<string, unknown>;
}

/**
 * The pregen editor's character field: pick one of your saved characters to share (a snapshot,
 * taken now). Editing an existing pregen keeps its snapshot unless you pick again.
 */
export function PregenCharacterField({
  snapshot,
  initialId,
  onPicked,
}: {
  snapshot: Record<string, unknown> | null;
  /** Preselect this character (e.g. "Share as pregen…" from My Characters). */
  initialId?: string;
  onPicked: (record: Record<string, unknown>) => void;
}) {
  const [characters, setCharacters] = useState<CharacterSummary[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [error, setError] = useState("");

  const pick = async (id: string) => {
    setChosen(id);
    if (!id) return;
    setError("");
    try {
      onPicked(pregenSnapshot(await fetchCharacter(id)));
    } catch {
      setError("Couldn't load that character.");
    }
  };

  useEffect(() => {
    let live = true;
    void listCharacters()
      .then((list) => {
        if (!live) return;
        setCharacters(list.sort((a, b) => (a.name || "").localeCompare(b.name || "")));
        if (initialId && list.some((c) => c.id === initialId)) void pick(initialId);
      })
      .catch(() => live && setCharacters([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = typeof snapshot?.name === "string" ? snapshot.name || "Unnamed Character" : null;
  return (
    <>
      <select value={chosen} onChange={(e) => void pick(e.target.value)} disabled={characters === null}>
        <option value="">{characters === null ? "Loading your characters…" : current ? `Keep the snapshot of ${current}` : "Choose one of your saved characters…"}</option>
        {(characters ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name || "Unnamed Character"}
          </option>
        ))}
      </select>
      <small className="muted">
        {characters?.length === 0
          ? "Save a character to your account first; pregens are made from saved characters."
          : "Shares the character as saved now (notes included). Later changes to it don't change the pregen until you pick it again here."}
      </small>
      {error ? <small className="npc-error">{error}</small> : null}
    </>
  );
}
