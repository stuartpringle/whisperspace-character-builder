import { useCallback, useEffect, useState } from "react";
import type { PlatformClient } from "@whisperspace/sdk/platform-client";
import type { HomebrewItem } from "../model/homebrew";
import { useShowGm } from "../ui/showGm";

/**
 * The homebrew the builder offers: official homebrew, the signed-in user's own (the API's default
 * scope), and what's in their own and followed lists (scope "lists"; those items name their
 * lists; modules-only ones when this person sees GM content, ui/showGm.ts). Reloads when the user changes; editors report changes through upsert/remove so the Gear
 * page and the Equipment shop update at once.
 */
export function useHomebrew(client: PlatformClient, userId: string | null) {
  const [items, setItems] = useState<HomebrewItem[]>([]);
  const [error, setError] = useState("");

  const [gm] = useShowGm();
  const reload = useCallback(async () => {
    const [result, inLists] = await Promise.all([client.listHomebrew(), userId ? client.listHomebrew({ scope: "lists", gm }) : null]);
    if (result.ok) {
      // Each entry once; the copy from "lists" says which lists hold it.
      const byId = new Map(result.data.items.map((item) => [item.id, item]));
      if (inLists?.ok) for (const item of inLists.data.items) byId.set(item.id, item);
      setItems([...byId.values()].sort((a, b) => a.name.localeCompare(b.name)));
      setError("");
    } else {
      setError("Couldn't load your homebrew gear.");
    }
    // userId: a different user (or none) sees different homebrew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, userId, gm]);

  useEffect(() => {
    void reload();
    // Homebrew made on the Gear page in another tab shows up when you come back to this one.
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reload]);

  const upsert = useCallback((item: HomebrewItem) => {
    setItems((prev) => {
      const next = prev.some((i) => i.id === item.id) ? prev.map((i) => (i.id === item.id ? item : i)) : [...prev, item];
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });
  }, []);
  const remove = useCallback((id: string) => setItems((prev) => prev.filter((i) => i.id !== id)), []);

  return { items, error, reload, upsert, remove };
}

export type Homebrew = ReturnType<typeof useHomebrew>;
