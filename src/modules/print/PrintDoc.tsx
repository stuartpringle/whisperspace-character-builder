import { createElement, useMemo, type CSSProperties } from "react";
import { parseHandoutText, renderHandoutText } from "@whisperspace/sdk";
import { BADGE_INK, CREATOR_BADGE, CREATOR_KIT_LIVE, moduleFooterText, moduleStyleCssVars, type ModuleDocBlock, type ModuleDocument, type ModuleStyle } from "@whisperspace/sdk/platform-client";
import { Flowchart } from "./Flowchart";
import "./printFonts";
import "./print.css";

function Rich({ text }: { text: string }) {
  const blocks = useMemo(() => parseHandoutText(text), [text]);
  return <>{renderHandoutText(blocks, createElement as never)}</>;
}

/** A module document (sdk moduleDocument) laid out in a print style. imageUrl: a picture's link, once fetched. */
export function PrintDoc({ doc, style, imageUrl }: { doc: ModuleDocument; style: ModuleStyle; imageUrl: (fileId: string) => string | undefined }) {
  const vars = moduleStyleCssVars(style) as CSSProperties;
  // The footer line in the page's bottom margin when printing (Chrome draws @page margin boxes).
  const footer = style.page.footer ? `@bottom-center { content: ${JSON.stringify(moduleFooterText(doc.title, doc.version))}; font: 7pt sans-serif; color: #6b7280; }` : "";
  const badge = CREATOR_KIT_LIVE && style.page.badge;
  return (
    <article className="print-doc" style={vars}>
      <style>{`@page { size: ${style.page.size === "letter" ? "letter" : "A4"}; margin: ${style.page.margin}mm; ${footer} }`}</style>
      {doc.blocks.map((b, i) => (
        <PrintBlock key={i} block={b} imageUrl={imageUrl} />
      )).flatMap((el, i) => (i === 0 && badge ? [el, <CompatibleBadge key="badge" />] : [el]))}
      {style.page.footer ? <p className="ms-footer-preview">{moduleFooterText(doc.title, doc.version)}</p> : null}
    </article>
  );
}

/** The "Compatible with Whisperspace" badge (creator kit): under the title, on the right (the PDF puts it in page 1's bottom corner). */
function CompatibleBadge() {
  return (
    <svg className="ms-badge" viewBox={`0 0 ${CREATOR_BADGE.width} ${CREATOR_BADGE.height}`} role="img" aria-label="Compatible with Whisperspace">
      {CREATOR_BADGE.paths.map((d, i) => <path key={i} d={d} fill={BADGE_INK.dark} />)}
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
        <figure className="ms-table">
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
        <figure className="ms-image">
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
