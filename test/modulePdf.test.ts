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
