import { useEffect } from "react";

const SITE = "Whisperspace Character Builder";

/** Sets the browser tab title to "<page> · Whisperspace Character Builder" (or just the site name). */
export function useDocumentTitle(page?: string) {
  useEffect(() => {
    const trimmed = page?.trim();
    document.title = trimmed ? `${trimmed} · ${SITE}` : SITE;
  }, [page]);
}
