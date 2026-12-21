import { createElement, useMemo, type CSSProperties } from "react";
import { parseHandoutText, renderHandoutText } from "@whisperspace/sdk";
import {
  BADGE_INK,
  CREATOR_BADGE,
  CREATOR_KIT_LIVE,
  MODULE_BOX_ROLES,
  moduleFooterText,
  moduleStyleCssVars,
  type ModuleDocBlock,
  type ModuleDocument,
  type ModuleStyle,
} from "@whisperspace/sdk/platform-client";
import { Flowchart } from "./Flowchart";
import "./printFonts";
import "./print.css";

function Rich({ text }: { text: string }) {
  const blocks = useMemo(() => parseHandoutText(text), [text]);
  return <>{renderHandoutText(blocks, createElement as never)}</>;
}

const PAGE_HEIGHT_MM = { a4: 297, letter: 279.4 } as const;
const cssUrl = (url: string) => `url(${JSON.stringify(url)})`;

/**
 * A module document (sdk moduleDocument) laid out in a print style. imageUrl: a picture's link,
 * once fetched (module files, official art, the cover). printArt false: the page art shows on
 * screen but is left out when printed (printer-friendly).
 */
export function PrintDoc({ doc, style, imageUrl, printArt = true }: { doc: ModuleDocument; style: ModuleStyle; imageUrl: (fileId: string) => string | undefined; printArt?: boolean }) {
  const page = style.page;
  const pageH = PAGE_HEIGHT_MM[page.size];
  const vars = { ...moduleStyleCssVars(style), "--ms-page-h": `${pageH}mm` } as CSSProperties;
  // The footer line in the page's bottom margin when printing (Chrome draws @page margin boxes).
  const footer = page.footer ? `@bottom-center { content: ${JSON.stringify(moduleFooterText(doc.title, doc.version))}; font: 7pt sans-serif; color: #6b7280; }` : "";
  const badge = CREATOR_KIT_LIVE && page.badge;
  // Border pictures: CSS border-image on each box role that has one.
  const borderImages = MODULE_BOX_ROLES.flatMap((role) => {
    const bi = style.roles[role].borderImage;
    const url = bi ? imageUrl(bi.fileId) : undefined;
    return bi && url ? [`.print-doc .ms-${role}.ms-box, .print-doc figure.ms-${role} { border: ${bi.width}pt solid transparent; border-image: ${cssUrl(url)} ${bi.slice}% / ${bi.width}pt stretch; border-radius: 0; clip-path: none; padding: 0.4em 0.6em; }`] : [];
  }).join("\n");
  const bg = page.image ? imageUrl(page.image.fileId) : undefined;
  const first = page.firstPageImage ? imageUrl(page.firstPageImage.fileId) : undefined;
  const frame = page.frame ? imageUrl(page.frame.fileId) : undefined;
  const cover = page.coverPage && doc.cover ? imageUrl(doc.cover) : undefined;
  const fitSize = (fit: "cover" | "contain" | "tile") => (fit === "tile" ? "auto" : fit === "cover" ? `auto ${pageH}mm` : `100% auto`);
  // With a cover page, the title and byline are on the cover.
  const blocks = page.coverPage ? doc.blocks.filter((b, i) => !(i === 0 && b.kind === "heading" && b.level === 1) && !(i === 1 && b.kind === "text" && b.role === "caption" && b.text === doc.byline)) : doc.blocks;
  const classes = ["print-doc", page.sectionBreak === "page" ? "ms-break-sections" : "", printArt ? "" : "ms-art-screen-only"].filter(Boolean).join(" ");
  return (
    <article className={classes} style={vars}>
      <style>{`@page { size: ${page.size === "letter" ? "letter" : "A4"}; margin: ${page.margin}mm; ${footer} }\n${borderImages}`}</style>
      {page.color || bg ? (
        <div
          className="ms-page-art ms-page-bg"
          aria-hidden="true"
          style={{ backgroundColor: page.color ?? undefined }}
        >
          {bg && page.image ? <div className="ms-page-picture" style={{ backgroundImage: cssUrl(bg), backgroundSize: fitSize(page.image.fit), backgroundRepeat: page.image.fit === "tile" ? "repeat" : "repeat-y", opacity: page.image.strength / 100 }} /> : null}
        </div>
      ) : null}
      {first && page.firstPageImage ? <div className="ms-page-art ms-page-first" aria-hidden="true" style={{ backgroundColor: page.color ?? "#fff", backgroundImage: cssUrl(first), backgroundSize: page.firstPageImage.fit === "cover" ? "cover" : "contain" }} /> : null}
      {frame ? <div className="ms-page-art ms-page-frame" aria-hidden="true" style={{ backgroundImage: cssUrl(frame) }} /> : null}
      {page.coverPage ? (
        <section className={`ms-cover${cover ? " has-picture" : ""}`} style={cover ? { backgroundImage: cssUrl(cover) } : undefined}>
          <div className="ms-cover-text">
            <h1 className="ms-heading1">{doc.title}</h1>
            {doc.byline ? <p className="ms-caption">{doc.byline}</p> : null}
            {badge ? <CompatibleBadge ink={cover ? BADGE_INK.light : BADGE_INK.dark} /> : null}
          </div>
        </section>
      ) : null}
      {blocks.map((b, i) => (
        <PrintBlock key={i} block={b} imageUrl={imageUrl} />
      )).flatMap((el, i) => (i === 0 && badge && !page.coverPage ? [el, <CompatibleBadge key="badge" />] : [el]))}
      {style.page.footer ? <p className="ms-footer-preview">{moduleFooterText(doc.title, doc.version)}</p> : null}
    </article>
  );
}

/** The "Compatible with Whisperspace" badge (creator kit): under the title, on the right (the PDF puts it in page 1's bottom corner). */
function CompatibleBadge({ ink = BADGE_INK.dark }: { ink?: string }) {
  return (
    <svg className="ms-badge" viewBox={`0 0 ${CREATOR_BADGE.width} ${CREATOR_BADGE.height}`} role="img" aria-label="Compatible with Whisperspace">
      {CREATOR_BADGE.paths.map((d, i) => <path key={i} d={d} fill={ink} />)}
    </svg>
  );
}

function PrintBlock({ block: b, imageUrl }: { block: ModuleDocBlock; imageUrl: (fileId: string) => string | undefined }) {
  switch (b.kind) {
    case "heading": {
      const Tag = (`h${b.level}` as "h1" | "h2" | "h3");
      return <Tag id={b.anchor} className={`ms-heading${b.level}`}>{b.text}</Tag>;
    }
    case "text":
      return (
        <div className={`ms-${b.role}${b.role === "readAloud" || b.role === "sidebar" ? " ms-box" : ""}`}>
          {b.label ? <strong className="ms-label">{b.label}</strong> : null}
          <Rich text={b.text} />
        </div>
      );
    case "statBlock":
      return (
        <div id={b.anchor} className="ms-statBlock ms-box">
          <h3 className="ms-heading3">{b.title}</h3>
          <pre>{b.text.trim()}</pre>
        </div>
      );
    case "table":
      return (
        <figure className="ms-table ms-table-box">
          {b.title ? <figcaption className="ms-heading3">{b.title}</figcaption> : null}
          <table>
            <thead><tr>{b.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
        </figure>
      );
    case "image": {
      const url = imageUrl(b.fileId);
      return (
        <figure className={`ms-image${b.display ? ` ms-image-${b.display}` : ""}`}>
          <div className="ms-image-frame" style={b.width && b.height ? { aspectRatio: `${b.width} / ${b.height}` } : undefined}>
            {url ? <img src={url} alt={b.title} /> : <div className="ms-image-missing">{b.title}</div>}
            {b.pins.map((p) => <span key={p.n} className="ms-pin" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>{p.n}</span>)}
          </div>
          <figcaption className="ms-caption">{b.title}</figcaption>
        </figure>
      );
    }
    case "flowchart":
      return <figure className="ms-flowchart"><Flowchart chart={b.chart} /></figure>;
  }
}
