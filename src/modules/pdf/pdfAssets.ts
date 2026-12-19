// Fonts and pictures for a module PDF in the browser: the bundled fonts (pdfFontFiles.ts) or the
// module's own font files, unpacked to TrueType (sfnt.ts); pictures as PNG/JPEG, re-drawn when
// they're another type (WebP, GIF) or very large.
import { moduleFontFileId } from "@whisperspace/sdk/platform-client";
import type { ModulePdfAssets } from "./modulePdf";
import { PDF_FONT_URLS } from "./pdfFontFiles";
import { fontToSfnt } from "./sfnt";

/** Longest side of a picture in the PDF (about 250 dpi across an A4 page). */
const MAX_IMAGE_SIDE = 3000;

async function fetchBytes(url: string): Promise<Uint8Array | null> {
  try {
    const r = await fetch(url);
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

async function pictureForPdf(blob: Blob): Promise<{ bytes: Uint8Array; type: "png" | "jpg" } | null> {
  const type = blob.type === "image/png" ? "png" : blob.type === "image/jpeg" ? "jpg" : null;
  const bitmap = await createImageBitmap(blob).catch(() => null);
  if (type && (!bitmap || Math.max(bitmap.width, bitmap.height) <= MAX_IMAGE_SIDE)) {
    bitmap?.close();
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type };
  }
  if (!bitmap) return null;
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // JPEG stays JPEG (photos, painted maps); anything else becomes PNG (keeps transparency).
  const outType = type === "jpg" ? "image/jpeg" : "image/png";
  const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outType, 0.88));
  return out ? { bytes: new Uint8Array(await out.arrayBuffer()), type: outType === "image/jpeg" ? "jpg" : "png" } : null;
}

/** Assets for moduleToPdf, given a way to get a module file's link. */
export function browserPdfAssets(link: (fileId: string) => Promise<string | null>): ModulePdfAssets {
  return {
    fallbackFont: "Inter",
    font: async (font, weight, italic) => {
      const fileId = moduleFontFileId(font);
      const url = fileId ? await link(fileId) : PDF_FONT_URLS[`${font}|${weight}|${italic}`];
      const bytes = url ? await fetchBytes(url) : null;
      return bytes ? fontToSfnt(bytes) : null;
    },
    image: async (fileId) => {
      const url = await link(fileId);
      if (!url) return null;
      try {
        const r = await fetch(url);
        return r.ok ? await pictureForPdf(await r.blob()) : null;
      } catch {
        return null;
      }
    },
  };
}
