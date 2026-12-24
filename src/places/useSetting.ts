// The places a module is set in, for its editor, page and print: loaded once per set of places.
import { useEffect, useMemo, useState } from "react";
import { NO_SETTING, loadSetting, settingLore, type LoadedSetting, type LoreEntry, type ModulePlaceRef, type PlatformClient } from "@whisperspace/sdk/platform-client";
import type { OfficialEntry } from "../catalog/officialEntries";
import { fromHomebrew, fromNpc, fromOfficial, memberKey, type ModuleMember } from "../modules/moduleMembers";

export function useSetting(client: PlatformClient, refs: ModulePlaceRef[] | undefined): { setting: LoadedSetting; loading: boolean } {
  const key = (refs ?? []).map((p) => p.id).join();
  const [state, setState] = useState<{ key: string; setting: LoadedSetting }>({ key: "", setting: NO_SETTING });
  useEffect(() => {
    if (!key) return setState({ key, setting: NO_SETTING });
    let active = true;
    void loadSetting(client, refs ?? []).then((setting) => active && setState({ key, setting }));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, key]);
  return { setting: state.setting, loading: state.key !== key };
}

/** The lore a place's own text can reach past its own: what it's inside. `gm`: with the GM's entries. */
export function useOuterLore(client: PlatformClient, listId: string, gm: boolean, enabled: boolean): LoreEntry[] {
  const [lore, setLore] = useState<LoreEntry[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void client.getSetting(listId, { gm }).then((r) => active && r.ok && setLore(settingLore(r.data.places)));
    return () => {
      active = false;
    };
  }, [client, listId, gm, enabled]);
  return lore;
}

/** A place a section can take from, with its members as a module shows its own (each saying which place it's from). */
export type SettingSource = { id: string; name: string; members: ModuleMember[] };

export function useSettingSources(setting: LoadedSetting, entries: Map<string, OfficialEntry>): SettingSource[] {
  return useMemo(
    () =>
      setting.places
        .filter((p) => p.used)
        .map((p) => {
          const c = setting.contents.get(p.id);
          const members = c ? [...c.npcs.map(fromNpc), ...c.homebrew.map(fromHomebrew), ...c.official.map((key) => fromOfficial(key, entries))] : [];
          return { id: p.id, name: p.name, members: members.map((m) => ({ ...m, shared: true, place: { id: p.id, name: p.name } })) };
        }),
    [setting, entries]
  );
}

/** Members by key: the module's own first, then its places'. */
export const membersByKey = (own: ModuleMember[], sources: SettingSource[]): Map<string, ModuleMember> =>
  new Map([...sources.flatMap((s) => s.members), ...own].map((m) => [memberKey(m), m]));
