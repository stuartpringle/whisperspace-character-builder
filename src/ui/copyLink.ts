import { alertDialog } from "./dialogs";

/** Copies a link. When the browser won't, shows it in a dialog to copy by hand. True when copied. */
export async function copyLink(url: string, title = "Link"): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    await alertDialog({ title, message: url });
    return false;
  }
}
