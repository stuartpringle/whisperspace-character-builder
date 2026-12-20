// A module as a PDF (pdf-lib, as the character sheet export uses): the sdk's module document laid
// out in the module's print style, with its fonts embedded, pictures, numbered map keys,
// the flowchart drawn as vectors, and page numbers. Pure layout: fonts and pictures come from the
// caller (assets), so it runs in the browser and in tests.
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {
  BADGE_INK,
  BADGE_MIN_WIDTH_MM,
  CREATOR_BADGE,
  CREATOR_KIT_LIVE,
  moduleFooterText,
  parseHandoutText,
  type HandoutInline,
  type ModuleDocBlock,
  type ModuleDocument,
  type ModuleFlowchart,
  type ModuleStyle,
  type ModuleTextRole,
  type ModuleTextStyle,
} from "@whisperspace/sdk";

export type ModulePdfAssets = {
  /** A font's file (TTF, OTF, WOFF or WOFF2) for a style's font name ("file:<id>" for the module's own), or null. */
  font: (font: string, weight: 400 | 700, italic: boolean) => Promise<Uint8Array | null>;
  /** A picture of the module as PNG or JPEG, or null. */
  image: (fileId: string) => Promise<{ bytes: Uint8Array; type: "png" | "jpg" } | null>;
  /** Used when a font can't be had (always available: the house body font). */
  fallbackFont: string;
};

const MM = 72 / 25.4;
const PAGE = { a4: [595.28, 841.89], letter: [612, 792] } as const;
const COLUMN_GAP = 7 * MM;

const hex = (h: string | null | undefined): RGB => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h ?? "");
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

type Run = { text: string; font: PDFFont; size: number; color: RGB; strike?: boolean; redacted?: boolean };
type Line = { runs: Run[]; height: number; width: number; indent: number; bullet?: string };

class Fonts {
  private cache = new Map<string, Promise<PDFFont>>();
  constructor(private doc: PDFDocument, private assets: ModulePdfAssets) {}
  get(font: string, weight: number, italic: boolean): Promise<PDFFont> {
    const w: 400 | 700 = weight >= 600 ? 700 : 400;
    const key = `${font}|${w}|${italic}`;
    let p = this.cache.get(key);
    if (!p) {
      p = (async () => {
        const tries: Array<[string, 400 | 700, boolean]> = [[font, w, italic], [font, w, false], [font, 400, italic], [font, 400, false], [this.assets.fallbackFont, w, italic], [this.assets.fallbackFont, 400, false]];
        for (const [f, ww, it] of tries) {
          const bytes = await this.assets.font(f, ww, it).catch(() => null);
          if (bytes) {
            try {
              // Whole, not subset: fontkit's subsetter crashes on some glyphs while saving (outside
              // any catch). The bundled fonts are already Latin-only files of a few dozen KB.
              // Contextual alternates off: Inter's swap "(" before a capital for a glyph whose width
              // pdf-lib measures wrongly, leaving a gap ("( CC BY 4.0) .").
              return await this.doc.embedFont(bytes, { features: { calt: false, case: false } });
            } catch {
              // Not a font fontkit reads: try the next.
            }
          }
        }
        throw new Error(`No font available for ${font}.`);
      })();
      this.cache.set(key, p);
    }
    return p;
  }
}

/** The text a font can draw: characters it lacks become "?" (fontkit would draw empty boxes). */
function drawable(font: PDFFont, text: string): string {
  const set = font.getCharacterSet();
  if (!set.length) return text;
  const has = new Set(set);
  return [...text].map((c) => (has.has(c.codePointAt(0)!) || c === " " ? c : c === " " ? " " : "?")).join("");
}

/** Lays out and draws; one per PDF. */
class Layout {
  doc: PDFDocument;
  style: ModuleStyle;
  fonts: Fonts;
  pageW: number;
  pageH: number;
  margin: number;
  cols: number;
  colW: number;
  page!: PDFPage;
  pages: PDFPage[] = [];
  col = 0;
  /** Distance from the page top where the current column's next block goes. */
  y = 0;
  /** Where the columns of the current band start (below a full-width block). */
  bandTop = 0;
  /** The lowest point any column reached in this band. */
  bandBottom = 0;
  /** The badge's corner of page 1 (bottom right, last column), kept clear of text: its height with a gap, or 0. */
  badgeRoom = 0;

  constructor(doc: PDFDocument, style: ModuleStyle, fonts: Fonts) {
    this.doc = doc;
    this.style = style;
    this.fonts = fonts;
    [this.pageW, this.pageH] = PAGE[style.page.size];
    this.margin = style.page.margin * MM;
    this.cols = style.page.columns;
    this.colW = (this.pageW - 2 * this.margin - (this.cols - 1) * COLUMN_GAP) / this.cols;
    this.newPage();
  }

  /** Badge size on page 1: 28 mm wide (never under the 20 mm minimum). */
  get badgeSize() {
    const width = Math.max(BADGE_MIN_WIDTH_MM, 28) * MM;
    return { width, height: (width * CREATOR_BADGE.height) / CREATOR_BADGE.width };
  }
  get bottom() {
    // Room for the footer, and on page 1 for the badge in the last column's corner.
    const badge = this.pages.length === 1 && this.col === this.cols - 1 ? this.badgeRoom : 0;
    return this.pageH - this.margin - 14 - badge;
  }
  colX(col = this.col) {
    return this.margin + col * (this.colW + COLUMN_GAP);
  }
  newPage() {
    this.page = this.doc.addPage([this.pageW, this.pageH]);
    this.pages.push(this.page);
    this.col = 0;
    this.y = this.bandTop = this.bandBottom = this.margin;
  }
  /** Moves to the next column (or page). */
  nextColumn() {
    this.bandBottom = Math.max(this.bandBottom, this.y);
    if (this.col + 1 < this.cols) {
      this.col++;
      this.y = this.bandTop;
    } else this.newPage();
  }
  atColumnTop() {
    return this.y === this.bandTop;
  }
  /** Space before a block (none at the top of a column). */
  space(pt: number) {
    if (!this.atColumnTop()) this.y += pt;
  }
  ensure(height: number) {
    if (this.y + height > this.bottom && !this.atColumnTop()) this.nextColumn();
  }
  /** A block across every column: below everything so far on this page. */
  fullWidthStart(height: number) {
    const top = Math.max(this.bandBottom, this.y, this.bandTop);
    if (top + height > this.bottom && top > this.margin) this.newPage();
    else {
      this.col = 0;
      this.y = this.bandTop = top;
    }
  }
  fullWidthEnd(height: number) {
    this.y = this.bandTop = this.bandBottom = this.y + height;
    this.col = 0;
  }
  role(role: ModuleTextRole): ModuleTextStyle {
    return this.style.roles[role];
  }
  pdfY(fromTop: number) {
    return this.pageH - fromTop;
  }

  // ---- text ---------------------------------------------------------------------------------

  async runsFor(inlines: HandoutInline[], s: ModuleTextStyle, extra: { bold?: boolean; italic?: boolean } = {}): Promise<Run[]> {
    const out: Run[] = [];
    for (const r of inlines) {
      const font = await this.fonts.get(s.font, r.bold || extra.bold ? 700 : s.weight, !!(r.italic || extra.italic || s.italic));
      const text = s.uppercase ? r.text.toUpperCase() : r.text;
      out.push({ text: drawable(font, text), font, size: s.size, color: hex(s.color), strike: r.strike, redacted: r.redacted });
    }
    return out;
  }

  /** Breaks runs into lines no wider than width (words; a word wider than the line is split). */
  wrap(runs: Run[], width: number, lineHeight: number, indent = 0, bullet?: string): Line[] {
    const lines: Line[] = [];
    let cur: Run[] = [];
    let curW = 0;
    const avail = () => width - indent;
    const push = () => {
      // Trailing spaces don't count.
      const last = cur[cur.length - 1];
      if (last) last.text = last.text.replace(/\s+$/, "");
      lines.push({ runs: cur, height: lineHeight, width: curW, indent, ...(lines.length === 0 && bullet ? { bullet } : {}) });
      cur = [];
      curW = 0;
    };
    for (const run of runs) {
      for (const token of run.text.split(/(\s+)/)) {
        if (!token) continue;
        const space = /^\s+$/.test(token);
        if (space && !cur.length) continue;
        let w = run.font.widthOfTextAtSize(token, run.size);
        if (!space && curW + w > avail() && cur.length) push();
        let piece = token;
        while (!space && w > avail()) {
          // Split a very long word.
          let n = piece.length;
          while (n > 1 && run.font.widthOfTextAtSize(piece.slice(0, n), run.size) > avail() - curW) n--;
          cur.push({ ...run, text: piece.slice(0, n) });
          curW += run.font.widthOfTextAtSize(piece.slice(0, n), run.size);
          push();
          piece = piece.slice(n);
          w = run.font.widthOfTextAtSize(piece, run.size);
        }
        if (!piece) continue;
        const prev = cur[cur.length - 1];
        if (prev && prev.font === run.font && prev.size === run.size && prev.strike === run.strike && prev.redacted === run.redacted && prev.color === run.color) prev.text += piece;
        else cur.push({ ...run, text: piece });
        curW += w;
      }
    }
    if (cur.length || !lines.length) push();
    return lines;
  }

  /** Lines for Markdown-subset text in a role. */
  async richLines(text: string, s: ModuleTextStyle, width: number): Promise<Line[]> {
    const lh = s.size * s.lineHeight;
    const lines: Line[] = [];
    const blocks = parseHandoutText(text);
    for (const [i, b] of blocks.entries()) {
      const gap = i > 0 ? s.size * 0.5 : 0;
      const before = lines.length;
      if (b.type === "p" || b.type === "quote") {
        for (const l of b.lines) lines.push(...this.wrap(await this.runsFor(l, s, b.type === "quote" ? { italic: true } : {}), width, lh, b.type === "quote" ? 8 : 0));
      } else if (b.type === "h1" || b.type === "h2") {
        lines.push(...this.wrap(await this.runsFor(b.line, s, { bold: true }), width, lh));
      } else if (b.type === "list") {
        for (const [n, item] of b.items.entries()) lines.push(...this.wrap(await this.runsFor(item, s), width, lh, 10, b.ordered ? `${n + 1}.` : "•"));
      } else if (b.type === "rule") {
        lines.push({ runs: [], height: lh, width: 0, indent: 0, bullet: "—rule—" });
      }
      if (gap && lines.length > before) lines[before] = { ...lines[before], height: lines[before].height + gap };
    }
    return lines;
  }

  drawLine(line: Line, x: number, top: number, s?: ModuleTextStyle) {
    const baseline = top + line.height - (line.runs[0]?.size ?? s?.size ?? 10) * 0.28 - Math.max(0, line.height - (line.runs[0]?.size ?? 10) * 1.25) / 2;
    if (line.bullet === "—rule—") {
      this.page.drawLine({ start: { x, y: this.pdfY(top + line.height / 2) }, end: { x: x + this.colW * 0.6, y: this.pdfY(top + line.height / 2) }, thickness: 0.5, color: hex(this.style.accent) });
      return;
    }
    let cx = x + line.indent;
    if (line.bullet && line.runs[0]) {
      const r = line.runs[0];
      const b = drawable(r.font, line.bullet);
      this.page.drawText(b, { x: x + line.indent - r.font.widthOfTextAtSize(b, r.size) - 3, y: this.pdfY(baseline), size: r.size, font: r.font, color: r.color });
    }
    for (const r of line.runs) {
      const w = r.font.widthOfTextAtSize(r.text, r.size);
      if (r.redacted) this.page.drawRectangle({ x: cx, y: this.pdfY(baseline) - r.size * 0.2, width: w, height: r.size * 0.95, color: rgb(0.1, 0.1, 0.1) });
      else this.page.drawText(r.text, { x: cx, y: this.pdfY(baseline), size: r.size, font: r.font, color: r.color });
      if (r.strike) this.page.drawLine({ start: { x: cx, y: this.pdfY(baseline) + r.size * 0.3 }, end: { x: cx + w, y: this.pdfY(baseline) + r.size * 0.3 }, thickness: 0.6, color: r.color });
      cx += w;
    }
  }

  /**
   * Places lines in the flow, splitting across columns; with a box, each piece gets the box's
   * fill and accent edge behind it.
   */
  placeLines(lines: Line[], opts: { box?: { fill: string | null; pad: number }; s?: ModuleTextStyle; keep?: number } = {}) {
    const pad = opts.box?.pad ?? 0;
    // Keep the first few lines together (a heading with what follows, a box's start).
    const keep = lines.slice(0, opts.keep ?? 2).reduce((h, l) => h + l.height, 0) + 2 * pad;
    this.ensure(keep);
    let i = 0;
    while (i < lines.length) {
      const top = this.y;
      let y = top + pad;
      const piece: Line[] = [];
      while (i < lines.length && (y + lines[i].height + pad <= this.bottom || (!piece.length && this.atColumnTop()))) {
        piece.push(lines[i]);
        y += lines[i].height;
        i++;
      }
      if (!piece.length) {
        this.nextColumn();
        continue;
      }
      const height = y - top + pad;
      if (opts.box) {
        const bx = this.colX();
        if (opts.box.fill) this.page.drawRectangle({ x: bx, y: this.pdfY(top + height), width: this.colW, height, color: hex(opts.box.fill) });
        this.page.drawRectangle({ x: bx, y: this.pdfY(top + height), width: 3, height, color: hex(this.style.accent) });
      }
      let ly = top + pad;
      // This column's x (a block that ran on from the last column is drawn here).
      const px = this.colX() + (opts.box ? pad + 3 : 0);
      for (const l of piece) {
        this.drawLine(l, px, ly, opts.s);
        ly += l.height;
      }
      this.y = top + height;
      this.bandBottom = Math.max(this.bandBottom, this.y);
      if (i < lines.length) this.nextColumn();
    }
  }

  // ---- blocks -------------------------------------------------------------------------------

  async heading(level: 1 | 2 | 3, text: string) {
    const role = (`heading${level}` as const);
    const s = this.role(role);
    const runs = await this.runsFor([{ text }], s);
    if (level === 1) {
      const lines = this.wrap(runs, this.pageW - 2 * this.margin, s.size * s.lineHeight);
      const height = s.spaceBefore + lines.reduce((h, l) => h + l.height, 0) + 6 + s.spaceAfter;
      this.fullWidthStart(height);
      let y = this.y + (this.atColumnTop() && this.y === this.margin ? 0 : s.spaceBefore);
      for (const l of lines) {
        this.drawLine(l, this.margin, y, s);
        y += l.height;
      }
      this.page.drawLine({ start: { x: this.margin, y: this.pdfY(y + 3) }, end: { x: this.pageW - this.margin, y: this.pdfY(y + 3) }, thickness: 1.5, color: hex(this.style.accent) });
      this.fullWidthEnd(y + 6 + s.spaceAfter - this.y);
      return;
    }
    this.space(s.spaceBefore);
    const lines = this.wrap(runs, this.colW, s.size * s.lineHeight);
    // A heading never ends a column: keep it with a few lines of what follows.
    this.ensure(lines.reduce((h, l) => h + l.height, 0) + this.role("body").size * this.role("body").lineHeight * 3);
    this.placeLines(lines, { s, keep: lines.length });
    this.y += s.spaceAfter;
  }

  async text(role: "body" | "readAloud" | "sidebar" | "caption", text: string, label?: string) {
    const s = this.role(role);
    const boxed = role === "readAloud" || role === "sidebar" || !!s.background;
    const pad = boxed ? s.size * 0.7 : 0;
    const width = this.colW - (boxed ? 2 * pad + 3 : 0);
    const lines: Line[] = [];
    if (label) lines.push(...this.wrap(await this.runsFor([{ text: label }], s, { bold: true }), width, s.size * s.lineHeight));
    lines.push(...(await this.richLines(text, s, width)));
    this.space(s.spaceBefore);
    this.placeLines(lines, { s, ...(boxed ? { box: { fill: s.background, pad } } : {}) });
    this.y += s.spaceAfter;
  }

  async statBlock(title: string, text: string) {
    const s = this.role("statBlock");
    const h = this.role("heading3");
    const pad = s.size * 0.8;
    const width = this.colW - 2 * pad - 3;
    const lines: Line[] = [...this.wrap(await this.runsFor([{ text: title }], h), width, h.size * h.lineHeight)];
    lines[0] = { ...lines[0], height: lines[0].height + 3 };
    for (const raw of text.trim().split("\n")) lines.push(...this.wrap(await this.runsFor([{ text: raw || " " }], s), width, s.size * s.lineHeight, raw.startsWith("- ") ? 8 : 0));
    this.space(s.spaceBefore);
    this.placeLines(lines, { s, box: { fill: s.background, pad }, keep: 6 });
    this.y += s.spaceAfter;
  }

  async table(title: string | undefined, head: string[], rows: string[][]) {
    const s = this.role("table");
    const h = this.role("heading3");
    this.space(s.spaceBefore);
    const lh = s.size * s.lineHeight;
    const bold = await this.fonts.get(s.font, 700, false);
    const regular = await this.fonts.get(s.font, s.weight, s.italic);
    const pad = 3;
    // The first column fits its widest cell (up to a third); the rest share what's left.
    const firstW = head.length > 1 ? Math.min(this.colW / 3, Math.max(...[head[0], ...rows.map((r) => r[0] ?? "")].map((c) => bold.widthOfTextAtSize(drawable(bold, c), s.size))) + 2 * pad) : this.colW;
    const restW = head.length > 1 ? (this.colW - firstW) / (head.length - 1) : 0;
    const widths = head.map((_, i) => (i === 0 ? firstW : restW));
    const cellLines = async (row: string[], font: PDFFont) =>
      Promise.all(row.map(async (c, i) => this.wrap([{ text: drawable(font, s.uppercase ? c.toUpperCase() : c), font, size: s.size, color: hex(s.color) }], widths[i] - 2 * pad, lh)));
    const headLines = await cellLines(head, bold);
    const rowLines = await Promise.all(rows.map((r) => cellLines(r, regular)));
    const rowH = (cells: Line[][]) => Math.max(...cells.map((c) => c.length)) * lh + 2 * pad;
    if (title) {
      const t = this.wrap(await this.runsFor([{ text: title }], h), this.colW, h.size * h.lineHeight);
      this.ensure(t.reduce((a, l) => a + l.height, 0) + rowH(headLines) + (rowLines[0] ? rowH(rowLines[0]) : 0));
      this.placeLines(t, { s: h, keep: t.length });
      this.y += 2;
    }
    const drawRow = (cells: Line[][], header: boolean) => {
      const height = rowH(cells);
      if (this.y + height > this.bottom && !this.atColumnTop()) {
        this.nextColumn();
        if (!header) drawRow(headLines, true);
      }
      let x = this.colX();
      cells.forEach((c, i) => {
        let y = this.y + pad;
        for (const l of c) {
          this.drawLine(l, x + pad, y);
          y += l.height;
        }
        x += widths[i];
      });
      this.y += height;
      this.page.drawLine({ start: { x: this.colX(), y: this.pdfY(this.y) }, end: { x: this.colX() + this.colW, y: this.pdfY(this.y) }, thickness: header ? 1.2 : 0.4, color: header ? hex(this.style.accent) : rgb(0.82, 0.84, 0.86) });
      this.bandBottom = Math.max(this.bandBottom, this.y);
    };
    drawRow(headLines, true);
    for (const r of rowLines) drawRow(r, false);
    this.y += s.spaceAfter;
  }

  async image(img: PDFImage | null, title: string, pins: Array<{ n: number; x: number; y: number }>, aspect: number) {
    const c = this.role("caption");
    let w = this.colW;
    let h = w / aspect;
    const maxH = this.bottom - this.bandTop - c.size * 3;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    this.space(6);
    this.ensure(h + c.size * 2);
    const x = this.colX() + (this.colW - w) / 2;
    const top = this.y;
    if (img) this.page.drawImage(img, { x, y: this.pdfY(top + h), width: w, height: h });
    else this.page.drawRectangle({ x, y: this.pdfY(top + h), width: w, height: h, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.6, borderDashArray: [3, 2] });
    const pinFont = await this.fonts.get(this.role("body").font, 700, false);
    for (const p of pins) {
      const label = String(p.n);
      const size = 7;
      const r = Math.max(6, pinFont.widthOfTextAtSize(label, size) / 2 + 3);
      const cx = x + p.x * w;
      const cy = this.pdfY(top + p.y * h);
      this.page.drawCircle({ x: cx, y: cy, size: r, color: hex(this.style.accent), borderColor: rgb(1, 1, 1), borderWidth: 1 });
      this.page.drawText(label, { x: cx - pinFont.widthOfTextAtSize(label, size) / 2, y: cy - size * 0.35, size, font: pinFont, color: rgb(1, 1, 1) });
    }
    this.y = top + h + 2;
    this.bandBottom = Math.max(this.bandBottom, this.y);
    await this.text("caption", title);
  }

  async flowchart(chart: ModuleFlowchart) {
    const W = 120, H = 34, GX = 34, GY = 12;
    const naturalW = chart.cols * (W + GX) - GX;
    const naturalH = chart.rows * (H + GY) - GY;
    // In a column when it's readable there (labels no smaller than about 6pt); otherwise across
    // the page, below what's already on it.
    const maxH = (this.bottom - this.margin) / 2;
    const inColumn = this.cols === 1 || Math.min(1, this.colW / naturalW, maxH / naturalH) >= 0.75;
    const fullW = inColumn ? this.colW : this.pageW - 2 * this.margin;
    const scale = Math.min(1, fullW / naturalW, maxH / naturalH);
    const height = naturalH * scale + 12;
    if (inColumn) {
      this.space(6);
      this.ensure(height);
    } else this.fullWidthStart(height);
    const ox = (inColumn ? this.colX() : this.margin) + (fullW - naturalW * scale) / 2;
    const oy = this.y + 4;
    const at = new Map(chart.nodes.map((n) => [n.id, n]));
    const accent = hex(this.style.accent);
    const body = this.role("body");
    const font = await this.fonts.get(body.font, 700, false);
    const capFont = await this.fonts.get(this.role("caption").font, 400, false);
    const P = (col: number, row: number) => ({ x: ox + col * (W + GX) * scale, y: oy + row * (H + GY) * scale });
    for (const e of chart.edges) {
      const a = at.get(e.from)!;
      const b = at.get(e.to)!;
      const pa = P(a.col, a.row);
      const pb = P(b.col, b.row);
      const forward = b.col > a.col;
      const x1 = forward ? pa.x + W * scale : pa.x + (W * scale) / 2;
      const y1 = forward ? pa.y + (H * scale) / 2 : pa.y + (b.row > a.row ? H * scale : 0);
      const x2 = forward ? pb.x : pb.x + (W * scale) / 2;
      const y2 = forward ? pb.y + (H * scale) / 2 : pb.y + (b.row > a.row ? 0 : H * scale);
      const mx = (x1 + x2) / 2;
      // drawSvgPath: coordinates from (0, pageTop) downwards.
      const d = forward ? `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` : `M${x1},${y1} C${x1 + 40 * scale},${y1} ${x2 + 40 * scale},${y2} ${x2},${y2}`;
      this.page.drawSvgPath(d, { x: 0, y: this.pageH, borderColor: accent, borderWidth: e.kind === "next" ? 0.7 : 1.1, ...(e.kind === "clue" ? { borderDashArray: [3, 2] } : {}) });
      // Arrowhead pointing along the last segment.
      const ang = forward ? 0 : y2 > y1 ? Math.PI / 2 : -Math.PI / 2;
      const s = 4;
      const tip = { x: x2, y: y2 };
      const l = { x: tip.x - s * Math.cos(ang) + (s / 2) * Math.sin(ang), y: tip.y - s * Math.sin(ang) - (s / 2) * Math.cos(ang) };
      const r = { x: tip.x - s * Math.cos(ang) - (s / 2) * Math.sin(ang), y: tip.y - s * Math.sin(ang) + (s / 2) * Math.cos(ang) };
      this.page.drawSvgPath(`M${tip.x},${tip.y} L${l.x},${l.y} L${r.x},${r.y} Z`, { x: 0, y: this.pageH, color: accent });
      if (e.label) {
        const size = 6.5 * Math.max(scale, 0.8);
        const label = drawable(capFont, e.label.length > 30 ? `${e.label.slice(0, 29)}…` : e.label);
        this.page.drawText(label, { x: (x1 + x2) / 2 - capFont.widthOfTextAtSize(label, size) / 2, y: this.pdfY((y1 + y2) / 2 - 2), size, font: capFont, color: hex(this.role("caption").color) });
      }
    }
    for (const n of chart.nodes) {
      const p = P(n.col, n.row);
      this.page.drawRectangle({ x: p.x, y: this.pdfY(p.y + H * scale), width: W * scale, height: H * scale, color: rgb(1, 1, 1), borderColor: accent, borderWidth: 1, ...(n.unreached ? { borderDashArray: [3, 2] } : {}) });
      const size = Math.max(6, 8 * scale);
      const lines = this.wrap([{ text: drawable(font, n.title), font, size, color: hex(body.color) }], W * scale - 8, size * 1.15).slice(0, 2);
      const total = lines.length * size * 1.15;
      let ly = p.y + (H * scale - total) / 2;
      for (const l of lines) {
        this.drawLine({ ...l, indent: (W * scale - 8 - l.width) / 2 }, p.x + 4, ly);
        ly += l.height;
      }
    }
    if (inColumn) {
      this.y += height;
      this.bandBottom = Math.max(this.bandBottom, this.y);
    } else this.fullWidthEnd(height);
  }

  /** Page numbers, and the footer line (style.page.footer) centred at the foot of each page. */
  async footers(doc: ModuleDocument) {
    const c = this.role("caption");
    const font = await this.fonts.get(c.font, 400, false);
    const size = Math.min(c.size, 7.5);
    const footer = this.style.page.footer ? drawable(font, moduleFooterText(doc.title, doc.version)) : null;
    const title = drawable(font, doc.title);
    this.pages.forEach((page, i) => {
      const y = this.margin - size * 1.2;
      const n = `${i + 1}`;
      page.drawText(n, { x: this.pageW - this.margin - font.widthOfTextAtSize(n, size), y, size, font, color: hex(c.color) });
      if (footer) page.drawText(footer, { x: (this.pageW - font.widthOfTextAtSize(footer, size)) / 2, y, size, font, color: hex(c.color) });
      else if (i > 0) page.drawText(title, { x: this.margin, y, size, font, color: hex(c.color) });
    });
  }

  /** The "Compatible with Whisperspace" badge, bottom right of page 1 (creator kit badge rules). */
  badge() {
    const page = this.pages[0];
    const { width, height } = this.badgeSize;
    const scale = width / CREATOR_BADGE.width;
    const x = this.pageW - this.margin - width;
    const top = this.pageH - this.margin - 14 - height;
    for (const d of CREATOR_BADGE.paths) page.drawSvgPath(d, { x, y: this.pageH - top, scale, color: hex(BADGE_INK.dark), borderWidth: 0 });
  }
}

/** The module document as PDF bytes. */
export async function moduleToPdf(doc: ModuleDocument, style: ModuleStyle, assets: ModulePdfAssets, meta: { author?: string | null } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(doc.title);
  if (meta.author) pdf.setAuthor(meta.author);
  pdf.setCreator("Whisperspace module builder");
  pdf.setProducer("Whisperspace (pdf-lib)");
  const layout = new Layout(pdf, style, new Fonts(pdf, assets));
  const badge = CREATOR_KIT_LIVE && style.page.badge;
  if (badge) layout.badgeRoom = layout.badgeSize.height + 8;
  const images = new Map<string, PDFImage | null>();
  for (const b of doc.blocks) await placeBlock(layout, pdf, b, assets, images);
  await layout.footers(doc);
  if (badge) layout.badge();
  return pdf.save();
}

async function placeBlock(layout: Layout, pdf: PDFDocument, b: ModuleDocBlock, assets: ModulePdfAssets, images: Map<string, PDFImage | null>) {
  switch (b.kind) {
    case "heading":
      return layout.heading(b.level, b.text);
    case "text":
      return layout.text(b.role, b.text, b.label);
    case "statBlock":
      return layout.statBlock(b.title, b.text);
    case "table":
      return layout.table(b.title, b.head, b.rows);
    case "flowchart":
      return layout.flowchart(b.chart);
    case "image": {
      if (!images.has(b.fileId)) {
        const got = await assets.image(b.fileId).catch(() => null);
        let img: PDFImage | null = null;
        try {
          img = got ? (got.type === "png" ? await pdf.embedPng(got.bytes) : await pdf.embedJpg(got.bytes)) : null;
        } catch {
          img = null;
        }
        images.set(b.fileId, img);
      }
      const img = images.get(b.fileId) ?? null;
      const aspect = img ? img.width / img.height : b.width && b.height ? b.width / b.height : 4 / 3;
      return layout.image(img, b.title, b.pins, aspect);
    }
  }
}
