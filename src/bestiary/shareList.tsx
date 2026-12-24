import { isPlaceList, type NpcList, type PlatformClient } from "@whisperspace/sdk/platform-client";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { GuidelinesNote } from "../ui/guidelines";
import { csrfToken, describeNpcError, withDisplayName } from "./client";

/** What a list is called: a place, a module, or a list. */
export const listNoun = (list: Pick<NpcList, "module">): "place" | "module" | "list" => (isPlaceList(list) ? "place" : list.module ? "module" : "list");

/**
 * Share a list (or module) publicly, or make it private again: confirms sharing, asks for a display
 * name when there's none, and says what went wrong. The note to show afterwards, or null (cancelled, failed).
 */
export async function shareNpcList(client: PlatformClient, list: NpcList, share: boolean): Promise<string | null> {
  const what = listNoun(list);
  if (share) {
    const ok = await confirmDialog({
      title: `Share "${list.name}" publicly?`,
      message: (
        <>
          Anyone can find it and follow it, credited to your display name. They see its public and official content{list.module ? ", and what you share in modules only" : ""}; your private
          NPCs and homebrew in it stay hidden.{list.hiddenCount ? ` (${list.hiddenCount} in it ${list.hiddenCount === 1 ? "isn't" : "aren't"} shared now.)` : ""}
          {list.module?.places?.length ? " Places it uses need sharing too: others don't get anything from a private one." : ""}
          <GuidelinesNote />
        </>
      ),
      confirmLabel: "Share publicly",
    });
    if (!ok) return null;
  } else {
    const ok = await confirmDialog({
      title: `Make "${list.name}" private?`,
      message: `Only you will see it. People following it lose it${list.module ? " (and its versions)" : ""} until you share it again.`,
      confirmLabel: "Make private",
    });
    if (!ok) return null;
  }
  const result = await withDisplayName(
    () => client.updateNpcList(list.id, { visibility: share ? "public" : "private" }, csrfToken()),
    `Shared ${what}s are credited to your display name. Choose one to share this ${what}.`
  );
  if (!result.ok) {
    await alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
    return null;
  }
  return share ? `Shared. Anyone can find this ${what} and follow it.` : `This ${what} is private again. Followers no longer see it.`;
}

/**
 * Delete a list or module after saying what goes with it (followers, published versions). Its NPCs
 * and homebrew stay. True once it's deleted; false if cancelled or it failed (the error is shown).
 */
export async function deleteNpcListConfirmed(client: PlatformClient, list: NpcList): Promise<boolean> {
  const kind = listNoun(list);
  const followers = list.followers ?? 0;
  const lost = [
    followers ? `${followers === 1 ? "1 person follows" : `${followers} people follow`} it and will lose it` : "",
    list.latestVersion ? `its published versions (latest: ${list.latestVersion.label}) are deleted too, for everyone on them` : "",
  ].filter(Boolean);
  const ok = await confirmDialog({
    title: `Delete the ${kind} "${list.name}"?`,
    message: `Only the ${kind} goes: its NPCs and homebrew stay in your bestiary.${lost.length ? ` But ${lost.join(", and ")}.` : ""}${kind === "module" ? " Campaigns running it keep their progress but can't open it." : kind === "place" ? " Places set in it stay, and keep its name." : ""} This can't be undone.`,
    confirmLabel: `Delete ${kind}`,
    danger: true,
  });
  if (!ok) return false;
  const result = await client.deleteNpcList(list.id, csrfToken());
  if (!result.ok) {
    await alertDialog({ title: "Something went wrong", message: describeNpcError(result) });
    return false;
  }
  return true;
}

/** A private copy of your list or module (same members, the module as saved, copies of its files); the copy, or null (it said what went wrong). */
export async function duplicateNpcList(client: PlatformClient, list: NpcList): Promise<NpcList | null> {
  const result = await client.duplicateNpcList(list.id, csrfToken());
  if (result.ok) return result.data.list;
  await alertDialog({ title: `Couldn't copy "${list.name}"`, message: describeNpcError(result) });
  return null;
}
