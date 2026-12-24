// Links for the pictures a module's print uses: its files (signed links from the API), official
// art the builder serves, and the cover (already a link). Shared by the print page and the Look
// panel's preview.
import { useEffect, useState } from "react";
import { isOfficialArt, type PlatformClient } from "@whisperspace/sdk/platform-client";

/** Official art ("official:<id>", sdk MODULE_OFFICIAL_ART) is served from public/module-art/<id>.png. */
export const officialArtUrl = (ref: string) => `${import.meta.env.BASE_URL}module-art/${encodeURIComponent(ref.slice("official:".length))}.png`;

/** A picture's link, or null when it can't be had. */
export async function modulePictureLink(client: PlatformClient, listId: string, ref: string): Promise<string | null> {
  if (isOfficialArt(ref)) return officialArtUrl(ref);
  if (/^(https?:)?\/\//.test(ref) || ref.startsWith("/")) return ref;
  const r = await client.getModuleFileLink(listId, ref);
  return r.ok ? r.data.url : null;
}

/** Links for these pictures, fetched once each, a few at a time (`from`: the list a picture is a file of, when not this one); and how many couldn't be had. */
export function usePictureLinks(client: PlatformClient, listId: string, refs: string[], from?: Map<string, string>): { links: Map<string, string>; failed: number } {
  const [state, setState] = useState<{ links: Map<string, string>; failed: number }>({ links: new Map(), failed: 0 });
  const key = [...new Set(refs)].sort().join("\n");
  useEffect(() => {
    const wanted = key ? key.split("\n") : [];
    let active = true;
    void (async () => {
      const got: Array<[string, string | null]> = [];
      for (let i = 0; i < wanted.length; i += 6) {
        got.push(...(await Promise.all(wanted.slice(i, i + 6).map(async (ref) => [ref, await modulePictureLink(client, from?.get(ref) ?? listId, ref)] as [string, string | null]))));
      }
      if (!active) return;
      setState({ links: new Map(got.flatMap(([ref, url]) => (url ? [[ref, url] as const] : []))), failed: got.filter(([, url]) => !url).length });
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, listId, key]);
  return state;
}
