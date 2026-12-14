// Logging in for another Whisperspace site: the shared header's "Log in" (shared-ui account.ts) opens
// https://builder.whisperspace.com/?login=1&return=<page>. The builder opens its login dialog and,
// once signed in (or straight away if already signed in), goes back to that page. Only pages on
// whisperspace.com and its subdomains, over https, are followed, so the link can't bounce anyone
// elsewhere.

export type LoginRequest = { returnTo: string | null };

/** A page on a Whisperspace site, or null. */
export function safeReturn(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  return host === "whisperspace.com" || host.endsWith(".whisperspace.com") ? url.href : null;
}

/** The request in `search` (`?login=1`, with an optional `return`), or null when there is none. */
export function readLoginRequest(search: string): LoginRequest | null {
  const params = new URLSearchParams(search);
  if (params.get("login") !== "1") return null;
  return { returnTo: safeReturn(params.get("return")) };
}

/** `search` without the login request's parameters. */
export function withoutLoginRequest(search: string): string {
  const params = new URLSearchParams(search);
  params.delete("login");
  params.delete("return");
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}
