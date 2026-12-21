import { updateAccountPreferences, type AuthUser } from "../platform/characterApi";

// What the builder keeps on the account (GET/PATCH /account/preferences, also on the session user),
// so every device and browser gets the same; localStorage keeps a copy for logged-out use.
export const PREF_VISIBILITY = "builder.visibility";
export const PREF_LANDING = "builder.landingPage";
export const PREF_CHARACTER_GROUPS = "characterGroups";

/** A preference from the signed-in account, or undefined when it has none. */
export function accountPreference(user: AuthUser | null, key: string): unknown {
  return user?.preferences?.[key];
}

/** Saves some preferences to the account (null removes one); an error message, or null when saved. */
export async function saveAccountPreferences(changes: Record<string, unknown | null>): Promise<string | null> {
  const result = await updateAccountPreferences(changes);
  if (result.ok) return null;
  return result.error === "network" ? "Couldn't reach Whisperspace. Try again." : result.message ?? "Couldn't save to your account. Try again.";
}
