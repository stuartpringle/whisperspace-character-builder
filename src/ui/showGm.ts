// Whether this person sees GM content: places' GM text, and the "modules only" NPCs and homebrew in modules
// and places they have. Their choice, kept in this browser; off until they turn it on.
import { useSyncExternalStore } from "react";

const KEY = "whisperspace.gm";
const listeners = new Set<() => void>();
const read = () => window.localStorage.getItem(KEY) === "1";

export function setShowGm(on: boolean): void {
  window.localStorage.setItem(KEY, on ? "1" : "0");
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};
export const useShowGm = (): [boolean, (on: boolean) => void] => [useSyncExternalStore(subscribe, read), setShowGm];
