// What a place has that a module doesn't: what it is and where (editor), and its page's way up, places inside,
// maps players may see, and the switch for its GM content (reader).
import { useEffect, useState } from "react";
import {
  MODULE_PLACES_MAX,
  PLACE_KINDS,
  PLACE_KIND_HINT,
  PLACE_KIND_LABEL,
  moduleFileTitle,
  type CommunityNpcList,
  type ModuleFile,
  type ModulePlaceRef,
  type NpcList,
  type PlaceDetails,
  type PlaceKind,
  type PlaceSurroundings,
  type PlatformClient,
} from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";
import { PLACES_PATH } from "../app/paths";
import { AppLink } from "../ui/AppLink";
import { Section } from "../ui/Section";

const placeHref = (id: string) => `${PLACES_PATH}/${encodeURIComponent(id)}`;

// ---- the editor ------------------------------------------------------------------------------

/** Which place this one is inside: yours, or one you follow. `current` keeps one that's neither (its name from the API). */
export function InsideSelect({ value, places, self, current, onChange }: { value: string | undefined; places: Array<NpcList | CommunityNpcList>; self?: string; current?: { id: string; name: string }; onChange: (id: string | undefined) => void }) {
  const choices = places.filter((p) => p.id !== self);
  const known = choices.some((p) => p.id === value);
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">Nowhere in particular</option>
      {value && !known ? <option value={value}>{current?.id === value ? current.name : "Another place"}</option> : null}
      {choices.map((p) => <option key={p.id} value={p.id}>{p.name}{"author" in p && p.author ? ` (by ${p.author})` : ""}</option>)}
    </select>
  );
}

/** Kind, inside, and whether others' places are listed: the first of a place's Details. */
export function PlaceFields({ place, saved, places, self, set }: { place: PlaceDetails; /** As last saved: names the outer place when it isn't in `places`. */ saved?: PlaceDetails; places: Array<NpcList | CommunityNpcList>; self: string; set: (patch: Partial<PlaceDetails>) => void }) {
  return (
    <>
      <label className="homebrew-field">
        <span>Kind</span>
        <select value={place.kind} title={PLACE_KIND_HINT[place.kind]} onChange={(e) => set({ kind: e.target.value as PlaceKind })}>
          {PLACE_KINDS.map((k) => <option key={k} value={k}>{PLACE_KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <label className="homebrew-field">
        <span>Inside</span>
        <InsideSelect value={place.parent} places={places} self={self} current={saved?.parent ? { id: saved.parent, name: saved.parentName ?? "Another place" } : undefined} onChange={(parent) => set({ parent, parentName: undefined })} />
      </label>
      <p className="muted homebrew-field wide">One of your places, or one you follow. Following someone else's lets you set yours inside it; nothing of theirs changes.</p>
      <label className="homebrew-field wide inline-check">
        <input type="checkbox" checked={place.listOthers !== false} onChange={(e) => set({ listOthers: e.target.checked ? undefined : false })} />
        <span>List other people's places set here on its page</span>
      </label>
    </>
  );
}

/** The places a module uses: each opens in a new tab; add one of yours, or one you follow. */
export function PlacesUsed({ used, choices, onAdd, onRemove, navigate }: { used: ModulePlaceRef[]; choices: Array<NpcList | CommunityNpcList>; onAdd: (place: ModulePlaceRef) => void; onRemove: (place: ModulePlaceRef) => void; navigate: BuilderApp["navigate"] }) {
  const free = choices.filter((c) => !used.some((p) => p.id === c.id));
  return (
    <div className="stack">
      {used.length ? (
        <ul className="place-list">
          {used.map((p) => {
            const known = choices.find((c) => c.id === p.id);
            return (
              <li key={p.id} className="inline wrap">
                <a href={placeHref(p.id)} target="_blank" rel="noopener">{p.name}</a>
                {known?.module?.place ? <small className="muted">{PLACE_KIND_LABEL[known.module.place.kind]}{"author" in known && known.author ? `, by ${known.author}` : ""}</small> : null}
                {known && known.visibility !== "public" ? <small className="balance-flag">private: share it before you publish this</small> : null}
                <button type="button" className="ghost icon-button" aria-label={`Take ${p.name} out`} title="Take it out" onClick={() => onRemove(p)}>×</button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {free.length && used.length < MODULE_PLACES_MAX ? (
        <select className="place-add" value="" aria-label="Add a place" onChange={(e) => {
          const picked = free.find((c) => c.id === e.target.value);
          if (picked) onAdd({ id: picked.id, name: picked.name });
        }}>
          <option value="">+ Add a place you have or follow…</option>
          {free.map((c) => <option key={c.id} value={c.id}>{c.name}{"author" in c && c.author ? ` (by ${c.author})` : ""}</option>)}
        </select>
      ) : !used.length ? (
        <p className="muted">You have no places yet. <AppLink href={PLACES_PATH} navigate={navigate}>Make one, or find one to follow</AppLink>.</p>
      ) : null}
    </div>
  );
}

// ---- the page --------------------------------------------------------------------------------

export function usePlaceSurroundings(client: PlatformClient, listId: string, enabled: boolean): PlaceSurroundings | null {
  const [found, setFound] = useState<PlaceSurroundings | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void client.getPlaceSurroundings(listId).then((r) => active && r.ok && setFound(r.data));
    return () => {
      active = false;
    };
  }, [client, listId, enabled]);
  return found;
}

/** Kepler System › Kepler Station: each opens. */
export function PlacePath({ path, navigate }: { path: PlaceSurroundings["path"]; navigate: BuilderApp["navigate"] }) {
  if (!path.length) return null;
  return (
    <nav className="place-path" aria-label="Where it is">
      {path.map((p, i) => (
        <span key={p.id ?? i}>
          {p.id ? <AppLink href={placeHref(p.id)} navigate={navigate}>{p.name}</AppLink> : <span className="muted">{p.name}</span>}
          <span className="muted" aria-hidden="true"> › </span>
        </span>
      ))}
    </nav>
  );
}

function PlaceList({ places, navigate }: { places: PlaceSurroundings["inside"]; navigate: BuilderApp["navigate"] }) {
  return (
    <ul className="place-list">
      {places.map((p) => (
        <li key={p.id}>
          <AppLink href={placeHref(p.id)} navigate={navigate}>{p.name}</AppLink>{" "}
          <small className="muted">{[PLACE_KIND_LABEL[p.kind], p.byAuthor || !p.author ? "" : `by ${p.author}`].filter(Boolean).join(", ")}</small>
          {p.blurb ? <p className="muted">{p.blurb.length > 160 ? `${p.blurb.slice(0, 160)}…` : p.blurb}</p> : null}
        </li>
      ))}
    </ul>
  );
}

/** The places inside this one: its author's, then others'. */
export function PlacesInside({ inside, navigate }: { inside: PlaceSurroundings["inside"]; navigate: BuilderApp["navigate"] }) {
  const own = inside.filter((p) => p.byAuthor);
  const others = inside.filter((p) => !p.byAuthor);
  return (
    <>
      {own.length ? <Section title="Inside it"><PlaceList places={own} navigate={navigate} /></Section> : null}
      {others.length ? <Section title="Set here by others"><PlaceList places={others} navigate={navigate} /></Section> : null}
    </>
  );
}

/** The players' maps, as pictures. */
export function PlayerMaps({ client, listId, files }: { client: PlatformClient; listId: string; files: ModuleFile[] }) {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const ids = files.map((f) => f.id).join();
  useEffect(() => {
    let active = true;
    void Promise.all(files.map(async (f) => [f.id, await client.getModuleFileLink(listId, f.id, { lasting: true })] as const)).then((all) => {
      if (active) setUrls(new Map(all.flatMap(([id, r]) => (r.ok ? [[id, r.data.url] as const] : []))));
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, listId, ids]);
  const shown = files.filter((f) => urls.has(f.id));
  if (!shown.length) return null;
  return (
    <Section title={shown.length === 1 ? "Map" : "Maps"}>
      {shown.map((f) => (
        <figure key={f.id} className="place-map">
          <img src={urls.get(f.id)} alt={moduleFileTitle(f)} loading="lazy" />
          {shown.length > 1 ? <figcaption className="muted">{moduleFileTitle(f)}</figcaption> : null}
        </figure>
      ))}
    </Section>
  );
}
