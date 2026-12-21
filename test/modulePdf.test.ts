import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { MODULE_HOUSE_STYLES, moduleDocument, type ModuleDetails } from "@whisperspace/sdk";
import { moduleToPdf, type ModulePdfAssets } from "../src/modules/pdf/modulePdf";
import { fontFileFormat, fontToSfnt } from "../src/modules/pdf/sfnt";

const fontDir = (family: string) => family.toLowerCase().replace(/\s+/g, "-");
const assets: ModulePdfAssets = {
  fallbackFont: "Inter",
  font: async (font, weight, italic) => {
    const dir = fontDir(font);
    const path = `node_modules/@fontsource/${dir}/files/${dir}-latin-${weight}-${italic ? "italic" : "normal"}.woff`;
    return existsSync(path) ? fontToSfnt(new Uint8Array(readFileSync(path))) : null;
  },
  image: async () => null,
};

const module: ModuleDetails = {
  blurb: "A smuggling job at the docks goes **sideways**.",
  synopsis: "The cargo is a person.\n\n- Vex lies\n- The patrol comes",
  tools: ["paths", "clocks", "mapkey"],
  clocks: [{ id: "c", name: "Harbour patrol", size: 6, everyRounds: 2, whenFull: "The patrol arrives." }],
  files: [{ id: "m", kind: "map", name: "dock.png", mime: "image/png", bytes: 1, width: 800, height: 500, pins: [{ id: "p", x: 0.3, y: 0.4, sectionId: "s2" }] }],
  sections: Array.from({ length: 8 }, (_, i) => ({
    id: `s${i + 1}`,
    title: `Section ${i + 1} — “quoted”`,
    blocks: [
      { id: `r${i}`, type: "readAloud" as const, text: "Rain hammers the glass. ".repeat(6) },
      { id: `t${i}`, type: "text" as const, text: "The GM explains things at length. ".repeat(25) + "Supercalifragilisticexpialidociouslylongwordthatneedssplittingacrossthecolumn." },
      ...(i === 1 ? [{ id: "f", type: "file" as const, fileId: "m" }, { id: "c1", type: "clue" as const, text: "A torn manifest.", to: "s3" }] : []),
    ],
    leads: i < 7 ? [{ to: `s${i + 2}` }] : [],
  })),
};
const npcs = new Map([["n1", { record: { name: "Vex", tier: 2 } as never, statBlock: "Name: Vex\nTier: 2\n\nCompetencies:\n- Persuade +3" }]]);

for (const style of MODULE_HOUSE_STYLES) {
  test(`PDF in ${style.name}`, async () => {
    const doc = moduleDocument({ title: "The Dock Job", author: "Sela", module, npcs, homebrew: new Map() });
    const bytes = await moduleToPdf(doc, style, assets, { author: "Sela" });
    const back = await PDFDocument.load(bytes);
    assert.ok(back.getPageCount() >= 2, "long text flows onto more pages");
    assert.equal(back.getTitle(), "The Dock Job");
    if (process.env.MODULE_PDF_OUT) writeFileSync(`${process.env.MODULE_PDF_OUT}/${style.name.replace(/\s+/g, "-")}.pdf`, bytes);
  });
}

test("a missing font falls back", async () => {
  const doc = moduleDocument({ title: "T", module: { sections: [{ id: "a", title: "A", blocks: [{ id: "b", type: "text", text: "Hi" }] }] }, npcs: new Map(), homebrew: new Map() });
  const style = { ...MODULE_HOUSE_STYLES[0], roles: { ...MODULE_HOUSE_STYLES[0].roles, body: { ...MODULE_HOUSE_STYLES[0].roles.body, font: "file:gone" } } };
  assert.ok((await moduleToPdf(doc, style, assets)).length > 1000);
});

test("WOFF unpacks to TrueType; WOFF2 isn't attempted", async () => {
  const woff = new Uint8Array(readFileSync("node_modules/@fontsource/inter/files/inter-latin-400-normal.woff"));
  const ttf = await fontToSfnt(woff);
  assert.ok(ttf);
  assert.equal(fontFileFormat(ttf), "ttf");
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(ttf);
  assert.ok(font.widthOfTextAtSize("Hello", 10) > 10);
  assert.equal(await fontToSfnt(new Uint8Array(readFileSync("node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2"))), null);
});

test("every bundled font has its PDF files, keyed as the PDF asks for them", async () => {
  const { MODULE_FONTS } = await import("@whisperspace/sdk");
  const src = readFileSync("src/modules/pdf/pdfFontFiles.ts", "utf8");
  for (const f of MODULE_FONTS) assert.ok(src.includes(`"${f.family}|400|false"`), `${f.family} regular`);
  assert.ok(!/\|(True|False)"/.test(src));
});

/** A PNG of w×h pixels, each from colour(x, y) as [r, g, b, a] (for page art in tests). */
async function png(w: number, h: number, colour: (x: number, y: number) => [number, number, number, number]): Promise<Uint8Array> {
  const { deflateSync } = await import("node:zlib");
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(colour(x, y), y * (w * 4 + 1) + 1 + x * 4);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

test("page art, cover page, borders, border pictures and picture display", async () => {
  const pictures: Record<string, Uint8Array> = {
    // A checked texture, a frame (solid edge, clear middle), an ornate border (dark corners), a map, the cover.
    texture: await png(64, 64, (x, y) => ((x >> 3) + (y >> 3)) % 2 ? [200, 170, 120, 255] : [240, 225, 190, 255]),
    frame: await png(100, 140, (x, y) => (x < 6 || y < 6 || x > 93 || y > 133 ? [30, 64, 175, 255] : [0, 0, 0, 0])),
    ornate: await png(30, 30, (x, y) => ((x < 10 || x >= 20) && (y < 10 || y >= 20) ? [127, 29, 29, 255] : x < 10 || x >= 20 || y < 10 || y >= 20 ? [234, 88, 12, 255] : [0, 0, 0, 0])),
    m: await png(80, 50, (x) => [20 + x * 2, 120, 160, 255]),
    "https://example.test/cover.png": await png(60, 80, (_, y) => [40, 20 + y, 90, 255]),
  };
  const art: ModulePdfAssets = { ...assets, image: async (ref) => (pictures[ref] ? { bytes: pictures[ref], type: "png" } : null) };
  const base = MODULE_HOUSE_STYLES[0];
  const style = {
    ...base,
    page: { ...base.page, color: "#fdf6e3", image: { fileId: "texture", fit: "tile" as const, strength: 25 }, frame: { fileId: "frame" }, coverPage: true, sectionBreak: "page" as const },
    roles: {
      ...base.roles,
      readAloud: { ...base.roles.readAloud, border: { style: "double" as const, width: 3, color: "#7c2d12", radius: 6 } },
      sidebar: { ...base.roles.sidebar, borderImage: { fileId: "ornate", slice: 33, width: 10 } },
      statBlock: { ...base.roles.statBlock, border: { style: "cut" as const, width: 1, color: null, radius: 8 } },
      table: { ...base.roles.table, border: { style: "dashed" as const, width: 0.75, color: "#64748b", radius: 4 } },
    },
  };
  const withDisplay: ModuleDetails = {
    ...module,
    cover: "https://example.test/cover.png",
    sections: module.sections.map((s, i) => (i === 1 ? { ...s, blocks: s.blocks.map((b) => (b.type === "file" ? { ...b, display: "banner" as const } : b)) } : s)),
  };
  const doc = moduleDocument({ title: "The Dock Job", author: "Sela", module: withDisplay, npcs, homebrew: new Map() });
  assert.equal(doc.cover, "https://example.test/cover.png");
  const bytes = await moduleToPdf(doc, style, art, { author: "Sela" });
  const back = await PDFDocument.load(bytes);
  assert.ok(back.getPageCount() >= 10, `a cover, then every section on its own page (${back.getPageCount()})`);
  if (process.env.MODULE_PDF_OUT) writeFileSync(`${process.env.MODULE_PDF_OUT}/Art.pdf`, bytes);

  // A page of its own, and the house style untouched by art it doesn't use.
  const paged = moduleDocument({ title: "T", module: { ...module, sections: [{ id: "a", title: "A", blocks: [{ id: "f", type: "file", fileId: "m", display: "page" }, { id: "t", type: "text", text: "After." }] }] }, npcs: new Map(), homebrew: new Map() });
  const pagedPdf = await PDFDocument.load(await moduleToPdf(paged, base, art));
  assert.ok(pagedPdf.getPageCount() >= 3, "title page, the picture's page, the text after it");
  if (process.env.MODULE_PDF_OUT) writeFileSync(`${process.env.MODULE_PDF_OUT}/Paged.pdf`, await pagedPdf.save());
});
