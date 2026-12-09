import { useCallback, useEffect, useState } from "react";
import type { PlatformClient } from "@whisperspace/sdk/platform-client";
import type { HomebrewItem } from "../model/homebrew";

/**
 * The homebrew gear the builder offers: official homebrew plus the signed-in user's own (the API's
 * default scope). Reloads when the user changes; editors report changes through upsert/remove so
 * the Gear page and the Equipment shop update at once.
 */
export function useHomebrew(client: PlatformClient, userId: string | null) {
  const [items, setItems] = useState<HomebrewItem[]>([]);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    const result = await client.listHomebrew();
    if (result.ok) {
      setItems(result.data.items);
      setError("");
    } else {
      setError("Couldn't load your homebrew gear.");
    }
    // userId: a different user (or none) sees different homebrew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, userId]);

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
