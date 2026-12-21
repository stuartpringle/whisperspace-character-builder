import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CharacterSheet } from "../model/character";
import { rememberCloudRevision } from "../storage/local";
import { fetchCharacter, listCharacters, saveCharacter, type AuthUser } from "../platform/characterApi";
import { CHARACTER_VISIBILITY_PREFS_KEY, CHARACTER_GROUPS_KEY, describeCharacterSaveError, type AppPage, type SortDirection, type CharacterSortKey, type CharacterSummaryEntry } from "./constants";
import type { MutableRefObject } from "react";
import { PREF_CHARACTER_GROUPS, accountPreference, saveAccountPreferences } from "./accountPreferences";

const sameGroup = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** My Characters: the account's character list, search and sort, groups, visibility and duplicates. */
export function useCharacterList(deps: {
  page: AppPage;
  user: AuthUser | null;
  characterLimit: number;
  activeSessionUserIdRef: MutableRefObject<string | null>;
}) {
  const { page, user, characterLimit, activeSessionUserIdRef } = deps;
  const [characterSummaries, setCharacterSummaries] = useState<
    CharacterSummaryEntry[]
  >([]);
  const [characterSheetsById, setCharacterSheetsById] = useState<Record<string, CharacterSheet>>({});
  const [characterListLoading, setCharacterListLoading] = useState<boolean>(false);
  const [characterListError, setCharacterListError] = useState<string>("");
  const [characterVisibilitySavingId, setCharacterVisibilitySavingId] = useState<string | null>(null);
  const [characterSearch, setCharacterSearch] = useState<string>("");
  const [characterGroupFilter, setCharacterGroupFilter] = useState<string>("all");
  const [characterTagsById, setCharacterTagsById] = useState<Record<string, string[]>>({});
  const [customCharacterGroups, setCustomCharacterGroups] = useState<string[]>([]);
  const [characterGroupDraft, setCharacterGroupDraft] = useState<string>("");
  const [groupsManagerOpen, setGroupsManagerOpen] = useState<boolean>(false);
  const [draggingGroupName, setDraggingGroupName] = useState<string | null>(null);
  const [groupDragOverName, setGroupDragOverName] = useState<string | null>(null);
  const [draggedCharacterId, setDraggedCharacterId] = useState<string | null>(null);
  const [characterSortKey, setCharacterSortKey] = useState<CharacterSortKey>("name");
  const [characterSortDirection, setCharacterSortDirection] = useState<SortDirection>("asc");
  const [characterListViewMode, setCharacterListViewMode] = useState<"grouped" | "all">(() => {
    if (!window.location.pathname.startsWith("/characters")) return "grouped";
    const groupedParam = new URLSearchParams(window.location.search).get("grouped");
    return groupedParam === "false" ? "all" : "grouped";
  });
  const [copiedCharacterId, setCopiedCharacterId] = useState<string | null>(null);
  const [groupRemovalTarget, setGroupRemovalTarget] = useState<string | null>(null);
  const [groupRemovalBusy, setGroupRemovalBusy] = useState<boolean>(false);
  const previousCharacterListUserIdRef = useRef<string | null>(null);
  const syncCharacterViewModeQuery = useCallback((mode: "grouped" | "all") => {
    if (!window.location.pathname.startsWith("/characters")) return;
    const url = new URL(window.location.href);
    if (mode === "all") {
      url.searchParams.set("grouped", "false");
    } else {
      url.searchParams.delete("grouped");
    }
    const next = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, "", next);
  }, []);

  useEffect(() => {
    setCustomCharacterGroups(readSavedCharacterGroups());
  }, []);

  // The account keeps the groups (their order, and groups nobody is in yet) for every device; this
  // browser keeps a copy. An account with none yet takes this browser's.
  const syncedGroupsRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user) {
      syncedGroupsRef.current = null;
      return;
    }
    const fromAccount = accountPreference(user, PREF_CHARACTER_GROUPS);
    if (!Array.isArray(fromAccount)) {
      syncedGroupsRef.current = "[]";
      return;
    }
    const groups = normalizeCharacterTags(fromAccount.map((g) => String(g)));
    syncedGroupsRef.current = JSON.stringify(groups);
    setCustomCharacterGroups(groups);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    localStorage.setItem(CHARACTER_GROUPS_KEY, JSON.stringify(customCharacterGroups));
    if (!user || syncedGroupsRef.current === null) return;
    const json = JSON.stringify(customCharacterGroups);
    if (json === syncedGroupsRef.current) return;
    // Saved once the changes stop for a moment (renaming and reordering come in bursts).
    const timer = window.setTimeout(() => {
      void saveAccountPreferences({ [PREF_CHARACTER_GROUPS]: customCharacterGroups }).then((error) => {
        if (!error) syncedGroupsRef.current = json;
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [customCharacterGroups, user]);

  const availableCharacterGroups = useMemo(() => {
    const fromTags = Array.from(new Set(Object.values(characterTagsById).flat())).sort((a, b) => a.localeCompare(b));
    const ordered: string[] = [];
    customCharacterGroups.forEach((group) => {
      const normalized = String(group).trim().replace(/\s+/g, " ");
      if (!normalized || ordered.some((g) => sameGroup(g, normalized))) return;
      ordered.push(normalized);
    });
    fromTags.forEach((group) => {
      if (ordered.some((g) => sameGroup(g, group))) return;
      ordered.push(group);
    });
    return ordered;
  }, [characterTagsById, customCharacterGroups]);

  useEffect(() => {
    const groupedParam = new URLSearchParams(window.location.search).get("grouped");
    if (availableCharacterGroups.length <= 0) {
      setCharacterGroupFilter("all");
      setCharacterListViewMode("all");
      return;
    }
    setCharacterListViewMode(groupedParam === "false" ? "all" : "grouped");
  }, [availableCharacterGroups.length]);

  const sortedSearchedCharacters = useMemo(() => {
    const query = characterSearch.trim().toLowerCase();
    const filtered = characterSummaries.filter((entry) => {
      const tags = characterTagsById[entry.id] ?? [];
      if (!query) return true;
      const name = (entry.name || "Unnamed Character").toLowerCase();
      if (name.includes(query)) return true;
      return tags.some((tag) => tag.includes(query));
    });
    const getValue = (entry: CharacterSummaryEntry) => {
      const full = characterSheetsById[entry.id];
      if (characterSortKey === "name") return (entry.name || "").toLowerCase();
      if (characterSortKey === "updatedAt") return entry.updatedAt || "";
      if (characterSortKey === "skillPoints") return full?.skillPoints ?? 0;
      if (characterSortKey === "phys") return full?.attributes?.phys ?? 0;
      if (characterSortKey === "ref") return full?.attributes?.ref ?? 0;
      if (characterSortKey === "soc") return full?.attributes?.soc ?? 0;
      if (characterSortKey === "ment") return full?.attributes?.ment ?? 0;
      if (characterSortKey === "weapon") return full?.weapons?.[0]?.name ?? "";
      if (characterSortKey === "armour") return full?.armour?.name ?? "";
      return "";
    };
    filtered.sort((a, b) => {
      const av = getValue(a);
      const bv = getValue(b);
      if (typeof av === "number" && typeof bv === "number") {
        return characterSortDirection === "asc" ? av - bv : bv - av;
      }
      const result = String(av).localeCompare(String(bv));
      return characterSortDirection === "asc" ? result : -result;
    });
    return filtered;
  }, [
    characterSummaries,
    characterTagsById,
    characterSheetsById,
    characterSearch,
    characterSortKey,
    characterSortDirection,
  ]);

  const sortedFilteredCharacters = useMemo(() => {
    if (characterGroupFilter === "all") return sortedSearchedCharacters;
    return sortedSearchedCharacters.filter((entry) => (characterTagsById[entry.id] ?? []).includes(characterGroupFilter));
  }, [characterGroupFilter, characterTagsById, sortedSearchedCharacters]);

  const characterGroupMembers = useMemo(() => {
    const grouped: Record<string, CharacterSummaryEntry[]> = {};
    availableCharacterGroups.forEach((group) => {
      grouped[group] = [];
    });
    sortedFilteredCharacters.forEach((entry) => {
      const groups = characterTagsById[entry.id] ?? [];
      groups.forEach((group) => {
        if (!grouped[group]) grouped[group] = [];
        grouped[group].push(entry);
      });
    });
    return grouped;
  }, [availableCharacterGroups, characterTagsById, sortedFilteredCharacters]);

  const readCharacterVisibilityPreferences = (): Record<string, "private" | "public"> => {
    try {
      const raw = localStorage.getItem(CHARACTER_VISIBILITY_PREFS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, "private" | "public">;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  };

  const writeCharacterVisibilityPreference = (id: string, visibility: "private" | "public") => {
    const prefs = readCharacterVisibilityPreferences();
    prefs[id] = visibility;
    localStorage.setItem(CHARACTER_VISIBILITY_PREFS_KEY, JSON.stringify(prefs));
  };

  const readSavedCharacterGroups = (): string[] => {
    try {
      const raw = localStorage.getItem(CHARACTER_GROUPS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return normalizeCharacterTags(parsed.map((value) => String(value)));
    } catch {
      return [];
    }
  };

  // Group names keep the case they're typed in ("Campaign Alpha"); two names that differ only in
  // case are the same group.
  const normalizeCharacterTag = (value: string) => value.trim().replace(/\s+/g, " ");
  const normalizeCharacterTags = (value: string[] | undefined) => {
    const out: string[] = [];
    for (const tag of value ?? []) {
      const name = normalizeCharacterTag(String(tag));
      if (name && !out.some((g) => sameGroup(g, name))) out.push(name);
    }
    return out;
  };

  const refreshCharacterList = async () => {
    const ownerUserId = activeSessionUserIdRef.current;
    if (!ownerUserId) return;
    setCharacterListLoading(true);
    setCharacterListError("");
    setCharacterSummaries([]);
    setCharacterSheetsById({});
    try {
      const summaries = await listCharacters();
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      setCharacterSummaries(summaries);
      const summaryTags: Record<string, string[]> = {};
      summaries.forEach((entry) => {
        const tags = normalizeCharacterTags(entry.tags);
        if (tags.length > 0) summaryTags[entry.id] = tags;
      });
      setCharacterTagsById(summaryTags);
      setCharacterGroupFilter((current) => {
        if (current === "all") return "all";
        return Object.values(summaryTags).some((tags) => tags.includes(current)) ? current : "all";
      });
      const details = await Promise.all(
        summaries.map(async (entry) => {
          try {
            const full = await fetchCharacter(entry.id);
            return [entry.id, full] as const;
          } catch {
            return null;
          }
        })
      );
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      const map: Record<string, CharacterSheet> = {};
      details.forEach((pair) => {
        if (!pair) return;
        map[pair[0]] = pair[1];
        const rawVisibility = (pair[1] as CharacterSheet & { visibility?: string }).visibility;
        if (rawVisibility === "private" || rawVisibility === "public") {
          writeCharacterVisibilityPreference(pair[0], rawVisibility);
        }
      });
      setCharacterSheetsById(map);
      const detailTags: Record<string, string[]> = {};
      Object.entries(map).forEach(([id, full]) => {
        const tags = normalizeCharacterTags(full.tags);
        if (tags.length > 0) detailTags[id] = tags;
      });
      setCharacterTagsById(detailTags);
      setCharacterGroupFilter((current) => {
        if (current === "all") return "all";
        return Object.values(detailTags).some((tags) => tags.includes(current)) ? current : "all";
      });
      setCustomCharacterGroups((current) => {
        const merged = normalizeCharacterTags([
          ...current,
          ...readSavedCharacterGroups(),
          ...Object.values(detailTags).flat(),
        ]);
        return merged;
      });
    } catch (err) {
      if (activeSessionUserIdRef.current !== ownerUserId) return;
      setCharacterListError(err instanceof Error ? err.message : "Failed to load characters");
    } finally {
      if (activeSessionUserIdRef.current === ownerUserId) {
        setCharacterListLoading(false);
      }
    }
  };

  const saveCharacterTags = async (characterId: string, tags: string[]): Promise<boolean> => {
    const nextTags = normalizeCharacterTags(tags);
    const current = characterSheetsById[characterId];
    if (!current) {
      setCharacterListError("Unable to update groups right now. Reload and try again.");
      return false;
    }

    setCharacterListError("");
    setCharacterTagsById((prev) => {
      if (nextTags.length === 0) {
        const { [characterId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [characterId]: nextTags };
    });

    try {
      const result = await saveCharacter({ ...current, tags: nextTags }, { useOptimisticLock: false });
      if (!result.ok) {
        if (result.error === "conflict" && result.conflict) {
          const conflict = result.conflict;
          const conflictTags = normalizeCharacterTags(conflict.tags);
          setCharacterSheetsById((prev) => ({ ...prev, [characterId]: conflict }));
          setCharacterSummaries((prev) =>
            prev.map((row) =>
              row.id === characterId ? { ...row, updatedAt: conflict.updatedAt || row.updatedAt } : row
            )
          );
          setCharacterTagsById((prev) => {
            if (conflictTags.length === 0) {
              const { [characterId]: _removed, ...rest } = prev;
              return rest;
            }
            return { ...prev, [characterId]: conflictTags };
          });
          setCharacterListError("Character changed elsewhere. Groups were refreshed to latest.");
          return false;
        }
        setCharacterListError("Failed to update groups.");
        await refreshCharacterList();
        return false;
      }

      const persistedTags = normalizeCharacterTags(result.sheet.tags);
      setCharacterSheetsById((prev) => ({ ...prev, [characterId]: result.sheet }));
      setCharacterSummaries((prev) =>
        prev.map((row) =>
          row.id === characterId
            ? {
                ...row,
                updatedAt: result.sheet.updatedAt || row.updatedAt,
                tags: persistedTags,
              }
            : row
        )
      );
      setCharacterTagsById((prev) => {
        if (persistedTags.length === 0) {
          const { [characterId]: _removed, ...rest } = prev;
          return rest;
        }
        return { ...prev, [characterId]: persistedTags };
      });
      setCustomCharacterGroups((current) =>
        normalizeCharacterTags([...current, ...persistedTags])
      );
      return true;
    } catch {
      setCharacterListError("Failed to update groups.");
      await refreshCharacterList();
      return false;
    }
  };

  const addCharacterGroup = () => {
    const normalized = normalizeCharacterTag(characterGroupDraft);
    if (!normalized) return;
    if (normalized.toLowerCase() === "ungrouped") {
      setCharacterListError("Ungrouped is a reserved group name.");
      return;
    }
    setCustomCharacterGroups((current) => normalizeCharacterTags([...current, normalized]));
    setCharacterListViewMode("grouped");
    syncCharacterViewModeQuery("grouped");
    setCharacterGroupFilter("all");
    setCharacterGroupDraft("");
  };

  /** Moves a group up (-1) or down (1) in the order: the keyboard and touch way to reorder. */
  const moveCharacterGroup = (group: string, delta: -1 | 1) => {
    const order = [...availableCharacterGroups];
    const from = order.indexOf(group);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    setCustomCharacterGroups(order);
  };

  /** Renames a group on every character in it. An error message, or null when done. */
  const renameCharacterGroup = async (from: string, to: string): Promise<string | null> => {
    const name = normalizeCharacterTag(to);
    if (!name) return "Give the group a name.";
    if (name === from) return null;
    if (name.toLowerCase() === "ungrouped") return "Ungrouped is a reserved group name.";
    if (availableCharacterGroups.some((g) => g !== from && sameGroup(g, name))) return `There's already a group called ${name}.`;
    for (const entry of characterSummaries) {
      const tags = characterTagsById[entry.id] ?? [];
      if (!tags.includes(from)) continue;
      if (!(await saveCharacterTags(entry.id, tags.map((t) => (t === from ? name : t))))) return "Couldn't rename it on every character. Try again.";
    }
    setCustomCharacterGroups((current) => (current.includes(from) ? current.map((g) => (g === from ? name : g)) : [...availableCharacterGroups.map((g) => (g === from ? name : g))]));
    setCharacterGroupFilter((current) => (current === from ? name : current));
    return null;
  };

  const reorderCharacterGroups = (fromGroup: string, toGroup: string) => {
    if (!fromGroup || !toGroup || fromGroup === toGroup) return;
    const order = [...availableCharacterGroups];
    const fromIndex = order.indexOf(fromGroup);
    const toIndex = order.indexOf(toGroup);
    if (fromIndex < 0 || toIndex < 0) return;
    const [moved] = order.splice(fromIndex, 1);
    order.splice(toIndex, 0, moved);
    setCustomCharacterGroups(order);
  };

  const assignCharacterToGroup = (characterId: string, group: string) => {
    const normalizedGroup = normalizeCharacterTag(group);
    if (!normalizedGroup) return;
    const current = characterTagsById[characterId] ?? [];
    if (current.length === 1 && current[0] === normalizedGroup) return;
    setCustomCharacterGroups((saved) => normalizeCharacterTags([...saved, normalizedGroup]));
    void saveCharacterTags(characterId, [normalizedGroup]);
  };

  /** Put a character in one group, or none ("" = Ungrouped). Keyboard/touch alternative to dragging. */
  const setCharacterGroup = (characterId: string, group: string) => {
    if (group) assignCharacterToGroup(characterId, group);
    else if ((characterTagsById[characterId] ?? []).length) removeAllCharacterGroups(characterId);
  };

  const [duplicatingCharacterId, setDuplicatingCharacterId] = useState<string | null>(null);
  /** Save a private copy of a cloud character as a new character ("<name> (copy)"). */
  /**
   * Saves a private copy of a character to the account (Duplicate, and Copy to my characters
   * from someone's shared character). The id of the copy, or why it couldn't be made.
   */
  const saveCharacterCopy = async (source: CharacterSheet, name: string): Promise<{ id: string } | { error: string }> => {
    const existing = await listCharacters().catch(() => characterSummaries);
    if (existing.length >= characterLimit) return { error: `You have as many characters as you can (${characterLimit}). Delete one before making a copy.` };
    try {
      const now = new Date().toISOString();
      const copy = { ...source, id: crypto.randomUUID(), name, createdAt: now, updatedAt: now };
      const result = await saveCharacter(copy, { create: true, visibility: "private", useOptimisticLock: false });
      if (!result.ok) return { error: describeCharacterSaveError(result) };
      rememberCloudRevision(result.sheet.id, result.sheet.updatedAt);
      await refreshCharacterList();
      return { id: result.sheet.id };
    } catch {
      return { error: "Couldn't copy the character. Check your connection and try again." };
    }
  };

  const duplicateCharacter = async (characterId: string) => {
    const source = characterSheetsById[characterId] ?? (await fetchCharacter(characterId).catch(() => null));
    if (!source) {
      setCharacterListError("Couldn't load that character to copy it.");
      return;
    }
    setDuplicatingCharacterId(characterId);
    setCharacterListError("");
    const result = await saveCharacterCopy(source, `${source.name || "Unnamed Character"} (copy)`);
    if ("error" in result) setCharacterListError(result.error);
    setDuplicatingCharacterId(null);
  };

  const removeAllCharacterGroups = (characterId: string) => {
    void saveCharacterTags(characterId, []);
  };

  const handleGroupDrop = (event: React.DragEvent<HTMLDivElement>, group: string) => {
    event.preventDefault();
    const characterId = event.dataTransfer.getData("text/character-id") || draggedCharacterId;
    setDraggedCharacterId(null);
    if (!characterId) return;
    assignCharacterToGroup(characterId, group);
  };

  const handleUngroupedDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const characterId = event.dataTransfer.getData("text/character-id") || draggedCharacterId;
    setDraggedCharacterId(null);
    if (!characterId) return;
    removeAllCharacterGroups(characterId);
  };

  const confirmRemoveGroup = async () => {
    if (!groupRemovalTarget) return;
    if (groupRemovalTarget === "ungrouped") return;
    setGroupRemovalBusy(true);
    setCharacterListError("");
    const target = groupRemovalTarget;
    try {
      const affectedCharacterIds = characterSummaries
        .map((entry) => entry.id)
        .filter((id) => (characterTagsById[id] ?? []).includes(target));
      for (const id of affectedCharacterIds) {
        const current = characterTagsById[id] ?? [];
        const ok = await saveCharacterTags(id, current.filter((group) => group !== target));
        if (!ok) {
          setGroupRemovalBusy(false);
          return;
        }
      }
      setCustomCharacterGroups((current) => current.filter((group) => group !== target));
      setCharacterGroupFilter((current) => (current === target ? "all" : current));
      setGroupRemovalTarget(null);
    } finally {
      setGroupRemovalBusy(false);
    }
  };

  const toggleSort = (key: CharacterSortKey) => {
    if (characterSortKey === key) {
      setCharacterSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setCharacterSortKey(key);
    setCharacterSortDirection("asc");
  };

  const sortHeaderLabel = (label: string, key: CharacterSortKey) => {
    if (characterSortKey !== key) return label;
    return `${label} ${characterSortDirection === "asc" ? "▲" : "▼"}`;
  };

  const toggleCharacterVisibility = async (entry: {
    id: string;
    visibility?: "private" | "public";
    name: string;
  }) => {
    const currentVisibility = entry.visibility === "public" ? "public" : "private";
    const nextVisibility = currentVisibility === "public" ? "private" : "public";
    const current = characterSheetsById[entry.id];
    if (!current) {
      setCharacterListError("Unable to update visibility right now. Reload and try again.");
      return;
    }
    setCharacterListError("");
    setCharacterVisibilitySavingId(entry.id);
    try {
      const result = await saveCharacter(current, {
        visibility: nextVisibility,
        useOptimisticLock: false,
      });
      if (!result.ok) {
        if (result.error === "conflict" && result.conflict) {
          const conflict = result.conflict;
          setCharacterSheetsById((prev) => ({ ...prev, [entry.id]: conflict }));
          setCharacterSummaries((prev) =>
            prev.map((row) =>
              row.id === entry.id
                ? {
                    ...row,
                    updatedAt: conflict.updatedAt || row.updatedAt,
                    visibility: nextVisibility,
                  }
                : row
            )
          );
          setCharacterListError("Character changed elsewhere. Visibility updated using latest version.");
        } else {
          setCharacterListError("Failed to update visibility.");
        }
        return;
      }
      setCharacterSheetsById((prev) => ({ ...prev, [entry.id]: result.sheet }));
      setCharacterSummaries((prev) =>
        prev.map((row) =>
          row.id === entry.id
            ? {
                ...row,
                updatedAt: result.sheet.updatedAt || row.updatedAt,
                visibility: nextVisibility,
              }
            : row
        )
      );
      writeCharacterVisibilityPreference(entry.id, nextVisibility);
    } catch {
      setCharacterListError("Failed to update visibility.");
    } finally {
      setCharacterVisibilitySavingId((currentId) => (currentId === entry.id ? null : currentId));
    }
  };

  useEffect(() => {
    const nextUserId = user?.id ?? null;
    const previousUserId = previousCharacterListUserIdRef.current;
    previousCharacterListUserIdRef.current = nextUserId;
    if (previousUserId === nextUserId) return;
    setCharacterSummaries([]);
    setCharacterSheetsById({});
    setCharacterTagsById({});
    setCharacterGroupFilter("all");
    setDraggedCharacterId(null);
    setCharacterListError("");
    setCharacterListLoading(false);
  }, [user]);

  // Keyed on the user's id: the session can hand back a new user object for the same person.
  useEffect(() => {
    if (page === "characters" && user) {
      void refreshCharacterList();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, user?.id]);

  return { moveCharacterGroup, renameCharacterGroup, saveCharacterCopy, characterSortKey, characterSortDirection, addCharacterGroup, availableCharacterGroups, characterGroupDraft, characterGroupFilter, characterGroupMembers, characterListError, characterListLoading, characterListViewMode, characterSearch, characterSheetsById, characterSummaries, characterTagsById, characterVisibilitySavingId, confirmRemoveGroup, copiedCharacterId, draggingGroupName, duplicateCharacter, duplicatingCharacterId, groupDragOverName, groupRemovalBusy, groupRemovalTarget, groupsManagerOpen, handleGroupDrop, handleUngroupedDrop, readCharacterVisibilityPreferences, refreshCharacterList, reorderCharacterGroups, setCharacterGroup, setCharacterGroupDraft, setCharacterGroupFilter, setCharacterListError, setCharacterListViewMode, setCharacterSearch, setCharacterSheetsById, setCharacterSummaries, setCharacterTagsById, setCopiedCharacterId, setDraggedCharacterId, setDraggingGroupName, setGroupDragOverName, setGroupRemovalTarget, setGroupsManagerOpen, sortHeaderLabel, sortedFilteredCharacters, sortedSearchedCharacters, syncCharacterViewModeQuery, toggleCharacterVisibility, toggleSort, writeCharacterVisibilityPreference };
}
