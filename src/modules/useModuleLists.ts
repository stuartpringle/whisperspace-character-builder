// The modules and places pages: which one the address opens, and your lists with the ones you follow.
import { useCallback, useEffect, useState } from "react";
import type { CommunityNpcList, NpcList } from "@whisperspace/sdk/platform-client";
import type { BuilderApp } from "../app/useBuilderApp";

/** /modules/:id/print, /places/:id/preview: the id and what's after it. */
function readRoute() {
  const [, , id, view] = window.location.pathname.split("/");
  return { id: id ? decodeURIComponent(id) : null, view: view ?? "" };
}

export function useListRoute(): { id: string | null; view: string } {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const onPop = () => setRoute(readRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return route;
}

export function useModuleLists({ platformClient: client, user }: BuilderApp) {
  const [own, setOwn] = useState<NpcList[]>([]);
  const [following, setFollowing] = useState<CommunityNpcList[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const load = useCallback(async () => {
    if (!user) return setLoaded(true);
    const result = await client.listNpcLists();
    setLoadError(!result.ok);
    if (result.ok) {
      setOwn(result.data.items);
      setFollowing(result.data.following ?? []);
    }
    setLoaded(true);
  }, [client, user]);
  useEffect(() => void load(), [load]);
  return { own, following, loaded, loadError, load };
}
