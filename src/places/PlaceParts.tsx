// What a place has that a module doesn't: what it is and where (editor), and its page's way up, places inside,
// maps players may see, and the switch for its GM content (reader).
import { useEffect, useState } from "react";
import {
  PLACE_KINDS,
  PLACE_KIND_HINT,
  PLACE_KIND_LABEL,
  moduleFileTitle,
  type CommunityNpcList,
  type ModuleFile,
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

// ---- the page --------------------------------------------------------------------------------

const GM_KEY = "whisperspace.places.gm";

/** Whether this reader sees places' GM content: their choice, kept in this browser. */
export function useShowGm(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => window.localStorage.getItem(GM_KEY) === "1");
  return [
    on,
    (next) => {
      setOn(next);
      window.localStorage.setItem(GM_KEY, next ? "1" : "0");
    },
  ];
}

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
