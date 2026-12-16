import { NAME_MAX_LENGTH } from "../app/constants";

/** "Dock Boss (copy)", kept within the API's name limit: the name a Duplicate gets. */
export function copyName(name: string): string {
  const suffix = " (copy)";
  return `${(name.trim() || "Unnamed").slice(0, NAME_MAX_LENGTH - suffix.length)}${suffix}`;
}
