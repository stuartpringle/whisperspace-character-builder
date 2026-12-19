import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  MAP_PINS_MAX,
  mapPinText,
  moduleFileTitle,
  newModuleId,
  sectionMapPins,
  type MapPin,
  type ModuleDetails,
  type ModuleFile,
  type ModuleSection,
  type PlatformClient,
} from "@whisperspace/sdk/platform-client";
import { Modal } from "../ui/Modal";

// A map's key (the "mapkey" tool): numbered pins on the map picture, each a section of the module
// or a short note. Authors click the map to add a pin, drag pins to move them, and name them or
// pick their section; changes go straight into the module's unsaved changes. Others see the map
// with its pins and the key beside it. Owlbear places the pins with the map (GM-only markers).

/** Under a section: where it is on the module's maps ("On the map: Dock 9, pin 3"). */
export function SectionOnMaps({ module, sectionId }: { module: Pick<ModuleDetails, "files">; sectionId: string }) {
  const found = sectionMapPins(module, sectionId);
  if (!found.length) return null;
  return <p className="muted map-key-where">On the map: {found.map((p) => `${moduleFileTitle(p.map)}, pin ${p.n}`).join("; ")}</p>;
}

/** The map picture with its numbered pins; editable: click to add, drag to move. */
function PinnedMap({ client, listId, map, pins, selected, onSelect, onAdd, onMove }: {
  client: PlatformClient;
  listId: string;
  map: ModuleFile;
  pins: MapPin[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onAdd?: (x: number, y: number) => void;
  onMove?: (id: string, x: number, y: number) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void client.getModuleFileLink(listId, map.id).then((r) => {
      if (!live) return;
      if (r.ok) setUrl(r.data.url);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [client, listId, map.id]);

  const frame = useRef<HTMLDivElement>(null);
  const dragging = useRef<string | null>(null);
  const at = (e: ReactPointerEvent) => {
    const box = frame.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)), y: Math.max(0, Math.min(1, (e.clientY - box.top) / box.height)) };
  };

  if (failed) return <p className="error">Couldn&apos;t load the map.</p>;
  return (
    <div
      ref={frame}
      className={`map-key-frame${onAdd ? " editable" : ""}`}
      // Tall maps stay on screen: no taller than 75% of the window.
      style={map.width && map.height ? { aspectRatio: `${map.width} / ${map.height}`, maxWidth: `calc(75vh * ${map.width} / ${map.height})` } : undefined}
      onPointerDown={(e) => {
        if (!onAdd || e.target !== e.currentTarget) return;
        const p = at(e);
        onAdd(p.x, p.y);
      }}
      onPointerMove={(e) => {
        if (!dragging.current || !onMove) return;
        const p = at(e);
        onMove(dragging.current, p.x, p.y);
      }}
      onPointerUp={() => {
        dragging.current = null;
      }}
    >
      {url ? <img src={url} alt={moduleFileTitle(map)} draggable={false} /> : <p className="muted">Loading the map…</p>}
      {pins.map((pin, i) => (
        <button
          key={pin.id}
          type="button"
          className={`map-pin${selected === pin.id ? " selected" : ""}`}
          style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}
          aria-label={`Pin ${i + 1}${pin.label ? `: ${pin.label}` : ""}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            onSelect(pin.id);
            if (!onMove) return;
            e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
            dragging.current = pin.id;
          }}
        >
          {i + 1}
        </button>
      ))}
    </div>
  );
}

/** The key beside the map. */
export function MapKeyDialog({ client, listId, map, sections, onChange, onClose }: {
  client: PlatformClient;
  listId: string;
  map: ModuleFile;
  sections: Array<Pick<ModuleSection, "id" | "title">>;
  /** Editing (the module's author): the new pins. Left out: look only. */
  onChange?: (pins: MapPin[]) => void;
  onClose: () => void;
}) {
  const pins = map.pins ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const set = (next: MapPin[]) => onChange?.(next);
  const patch = (id: string, change: Partial<MapPin>) => set(pins.map((p) => (p.id === id ? { ...p, ...change } : p)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= pins.length) return;
    const next = [...pins];
    const [p] = next.splice(from, 1);
    next.splice(to, 0, p);
    set(next);
  };
  const editing = !!onChange;
  const full = pins.length >= MAP_PINS_MAX;

  return (
    <Modal title={`Map key: ${moduleFileTitle(map)}`} onClose={onClose} cardClassName="map-key-card">
      {editing ? <p className="muted">{full ? `A map holds up to ${MAP_PINS_MAX} pins.` : "Click the map to add a numbered pin; drag a pin to move it. Name it, or pick the section it is."}</p> : null}
      <div className="map-key-layout">
        <PinnedMap
          client={client}
          listId={listId}
          map={map}
          pins={pins}
          selected={selected}
          onSelect={setSelected}
          onAdd={editing && !full ? (x, y) => {
            const pin: MapPin = { id: newModuleId(), x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 };
            set([...pins, pin]);
            setSelected(pin.id);
          } : undefined}
          onMove={editing ? (id, x, y) => patch(id, { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 }) : undefined}
        />
        <ol className="map-key-list">
          {!pins.length ? <li className="muted">{editing ? "No pins yet." : "This map has no key."}</li> : null}
          {pins.map((pin, i) => (
            <li key={pin.id} className={selected === pin.id ? "selected" : undefined} onFocus={() => setSelected(pin.id)} onClick={() => setSelected(pin.id)}>
              <span className="map-pin static" aria-hidden="true">{i + 1}</span>
              {editing ? (
                <div className="map-key-fields">
                  <input value={pin.label ?? ""} maxLength={120} placeholder={pin.sectionId ? sections.find((s) => s.id === pin.sectionId)?.title ?? "Label" : "Label"} aria-label={`Pin ${i + 1} label`} onChange={(e) => patch(pin.id, { label: e.target.value || undefined })} />
                  <select value={pin.sectionId ?? ""} aria-label={`Pin ${i + 1} section`} onChange={(e) => patch(pin.id, { sectionId: e.target.value || undefined })}>
                    <option value="">Not a section</option>
                    {sections.map((s) => <option key={s.id} value={s.id}>{s.title || "Untitled section"}</option>)}
                  </select>
                  <div className="inline">
                    <button type="button" className="ghost icon-button" aria-label={`Move pin ${i + 1} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
                    <button type="button" className="ghost icon-button" aria-label={`Move pin ${i + 1} down`} disabled={i === pins.length - 1} onClick={() => move(i, i + 1)}>↓</button>
                    <button type="button" className="ghost icon-button" aria-label={`Remove pin ${i + 1}`} onClick={() => set(pins.filter((p) => p.id !== pin.id))}>×</button>
                  </div>
                </div>
              ) : (
                <span>{mapPinText(map, pin, sections).replace(/^\d+( · )?/, "") || <span className="muted">(no name)</span>}</span>
              )}
            </li>
          ))}
        </ol>
      </div>
      <div className="inline">
        <button type="button" className="primary" onClick={onClose}>Done</button>
        {editing ? <span className="muted">Pins are part of the module&apos;s unsaved changes.</span> : null}
      </div>
    </Modal>
  );
}
