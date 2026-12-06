import type { NpcResult, PlatformClient } from "@whisperspace/sdk/platform-client";
import { readCsrfCookie } from "../platform/characterApi";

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
  too_many_lists: "You have 100 lists already: delete one you no longer use.",
  list_full: "That list is full (1000 NPCs).",
  list_not_found: "That list no longer exists.",
};

/** A readable message for a failed NPC request. */
export function describeNpcError(result: Extract<NpcResult<unknown>, { ok: false }>): string {
  if (result.error === "validation_failed" && Array.isArray(result.details)) {
    return `The server rejected this NPC: ${result.details.join("; ")}`;
  }
  const detail = (result.details as { message?: unknown } | undefined)?.message;
  return ERROR_MESSAGES[result.error] ?? (typeof detail === "string" ? detail : `Request failed (${result.status}: ${result.error}).`);
}
