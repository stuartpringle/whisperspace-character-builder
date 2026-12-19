// Fonts as PDFs need them: plain TrueType/OpenType (pdf-lib copies a whole font's bytes as they
// are, and readers can't use WOFF). TTF and OTF pass through; WOFF 1 is unpacked here (each table
// is zlib); WOFF2 isn't supported (it needs Brotli and glyph reconstruction), so it's null and the
// PDF falls back to the house font.

const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const u16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export type FontFileFormat = "ttf" | "otf" | "woff" | "woff2" | null;

export function fontFileFormat(b: Uint8Array): FontFileFormat {
  if (b.length < 12) return null;
  const tag = u32(b, 0);
  if (tag === 0x00010000 || tag === 0x74727565 /* true */) return "ttf";
  if (tag === 0x4f54544f /* OTTO */) return "otf";
  if (tag === 0x774f4646 /* wOFF */) return "woff";
  if (tag === 0x774f4632 /* wOF2 */) return "woff2";
  return null;
}

/** A font file as TrueType/OpenType bytes, or null when that can't be done. */
export async function fontToSfnt(bytes: Uint8Array): Promise<Uint8Array | null> {
  const format = fontFileFormat(bytes);
  if (format === "ttf" || format === "otf") return bytes;
  if (format !== "woff") return null;
  try {
    const flavor = u32(bytes, 4);
    const numTables = u16(bytes, 12);
    const tables: Array<{ tag: number; checksum: number; data: Uint8Array }> = [];
    for (let i = 0; i < numTables; i++) {
      const at = 44 + i * 20;
      const offset = u32(bytes, at + 4);
      const compLength = u32(bytes, at + 8);
      const origLength = u32(bytes, at + 12);
      const raw = bytes.subarray(offset, offset + compLength);
      const data = compLength < origLength ? await inflate(raw) : raw.slice();
      if (data.length !== origLength) return null;
      tables.push({ tag: u32(bytes, at), checksum: u32(bytes, at + 16), data });
    }
    let pow = 1;
    let log = 0;
    while (pow * 2 <= numTables) {
      pow *= 2;
      log++;
    }
    const headerLength = 12 + 16 * numTables;
    const size = tables.reduce((n, t) => n + ((t.data.length + 3) & ~3), headerLength);
    const out = new Uint8Array(size);
    const view = new DataView(out.buffer);
    view.setUint32(0, flavor);
    view.setUint16(4, numTables);
    view.setUint16(6, pow * 16);
    view.setUint16(8, log);
    view.setUint16(10, numTables * 16 - pow * 16);
    let offset = headerLength;
    tables.forEach((t, i) => {
      const at = 12 + i * 16;
      view.setUint32(at, t.tag);
      view.setUint32(at + 4, t.checksum);
      view.setUint32(at + 8, offset);
      view.setUint32(at + 12, t.data.length);
      out.set(t.data, offset);
      offset += (t.data.length + 3) & ~3;
    });
    return out;
  } catch {
    return null;
  }
}
