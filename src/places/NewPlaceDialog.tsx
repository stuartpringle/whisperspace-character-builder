import { useState } from "react";
import { PLACE_KINDS, PLACE_KIND_HINT, PLACE_KIND_LABEL, type CommunityNpcList, type NpcList, type PlaceKind, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { Modal } from "../ui/Modal";
import { useGuardedClose } from "../ui/useGuardedClose";
import { InsideSelect } from "./PlaceParts";

/** A new place: its name, what kind it is and what it's inside. The rest is written in the editor. */
export function NewPlaceDialog({ client, places, onCreated, onClose }: { client: PlatformClient; places: Array<NpcList | CommunityNpcList>; onCreated: (listId: string) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<PlaceKind>("station");
  const [parent, setParent] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Made already, when only saving what it is failed: the next try carries on from there. */
  const [madeId, setMadeId] = useState<string | null>(null);
  const close = useGuardedClose(name.trim() !== "", onClose);
  const create = async () => {
    setBusy(true);
    setError(null);
    let id = madeId;
    if (!id) {
      const made = await client.createNpcList({ name: name.trim() }, readCsrfCookie());
      if (!made.ok) {
        setBusy(false);
        return setError("Couldn't create the place. Try again in a moment.");
      }
      id = made.data.list.id;
      setMadeId(id);
    }
    const saved = await client.setListModule(id, { sections: [], place: { kind, ...(parent ? { parent } : {}) } }, readCsrfCookie());
    setBusy(false);
    if (!saved.ok) return setError(saved.message ?? "Couldn't save what it is. Try again in a moment.");
    onCreated(id);
  };
  return (
    <Modal title="New place" onClose={() => void close()} closeDisabled={busy}>
      <form
        className="homebrew-fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void create();
        }}
      >
        <label className="wide">
          Name
          <input value={name} maxLength={80} required data-autofocus placeholder="Kepler Station" disabled={!!madeId} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Kind
          <select value={kind} onChange={(e) => setKind(e.target.value as PlaceKind)}>
            {PLACE_KINDS.map((k) => <option key={k} value={k}>{PLACE_KIND_LABEL[k]}</option>)}
          </select>
        </label>
        <label>
          Inside
          <InsideSelect value={parent} places={places} onChange={setParent} />
        </label>
        <p className="muted wide">{PLACE_KIND_HINT[kind]}. It starts private; you choose when to share it.</p>
        {error ? <p className="error wide">{error}</p> : null}
        <div className="inline wide">
          <button type="submit" className="primary" disabled={busy || !name.trim()}>{busy ? "Creating…" : "Create place"}</button>
          <button type="button" className="ghost" disabled={busy} onClick={() => void close()}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
