import type { NpcList, PlatformClient } from "@whisperspace/sdk/platform-client";
import { alertDialog, confirmDialog } from "../ui/dialogs";
import { csrfToken, describeNpcError, withDisplayName } from "./client";

/**
 * Share a list (or module) publicly, or make it private again: confirms sharing, asks for a display
 * name when there's none, and says what went wrong. The note to show afterwards, or null (cancelled, failed).
 */
export async function shareNpcList(client: PlatformClient, list: NpcList, share: boolean): Promise<string | null> {
  const what = list.module ? "module" : "list";
  if (share) {
    const ok = await confirmDialog({
      title: `Share "${list.name}" publicly?`,
      message: (
        <>
          Anyone can find it and follow it, credited to your display name. They see its public and official content; your private
          NPCs and homebrew in it stay hidden.{list.hiddenCount ? ` (${list.hiddenCount} NPCs in it are private now.)` : ""}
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
