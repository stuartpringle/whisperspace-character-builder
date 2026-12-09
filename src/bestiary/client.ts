import type { NpcResult, PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";
import { chooseDisplayName } from "../ui/displayName";

export type { PlatformClient };

export function csrfToken(): string | undefined {
  return readCsrfCookie();
}

const ERROR_MESSAGES: Record<string, string> = {
  unauthenticated: "Please log in first.",
  csrf_mismatch: "Your session expired. Please log in again.",
  forbidden: "You can't change this NPC.",
  admin_required: "Only admins can publish official NPCs.",
  not_found: "That NPC doesn't exist or isn't shared with you.",
  conflict: "This NPC was changed somewhere else since you opened it. Reload to see the latest version.",
  unsupported_image: "Use a PNG, JPEG, WebP or GIF image.",
  image_too_large: "That image is too large (max 7 MB, 16 megapixels).",
  rate_limited: "Too many requests. Please wait a moment and try again.",
  prompt_too_long: "That image description is too long (max 2000 characters).",
  style_too_long: "That art style is too long (max 1000 characters).",
  setting_too_long: "That setting text is too long (max 1500 characters).",
  list_not_found: "That list no longer exists, or isn't shared.",
  display_name_required: "Choose a display name before sharing (Settings → Account).",
  own_list: "That's your own list.",
};

/** A readable message for a failed NPC request. */
export function describeNpcError(result: Extract<NpcResult<unknown>, { ok: false }>): string {
  if (result.error === "validation_failed" && Array.isArray(result.details)) {
    return `The server rejected this NPC: ${result.details.join("; ")}`;
  }
  const detail = (result.details as { message?: unknown } | undefined)?.message;
  return ERROR_MESSAGES[result.error] ?? (typeof detail === "string" ? detail : `Request failed (${result.status}: ${result.error}).`);
}

/**
 * Runs a request that may share something; when the server says a display name is needed first,
 * asks for one (explaining `reason`) and tries once more.
 */
export async function withDisplayName<T>(run: () => Promise<NpcResult<T>>, reason: string): Promise<NpcResult<T>> {
  const first = await run();
  if (first.ok || first.error !== "display_name_required") return first;
  const name = await chooseDisplayName({ reason });
  return name ? run() : first;
}
