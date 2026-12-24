import { createElement, useMemo } from "react";
import { HANDOUT_TEXT_CSS, handoutFont, parseHandoutText, renderHandoutText } from "@whisperspace/sdk";
import { LoreLink } from "../lore/LoreText";
import "@fontsource/special-elite/latin-400.css";
import "@fontsource/caveat/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import "@fontsource/eb-garamond/latin-400.css";
import "@fontsource/eb-garamond/latin-400-italic.css";
import "@fontsource/eb-garamond/latin-700.css";
import "@fontsource/vt323/latin-400.css";
import "@fontsource/orbitron/latin-400.css";
import "@fontsource/orbitron/latin-700.css";

if (typeof document !== "undefined" && !document.getElementById("handout-text-css")) {
  const style = document.createElement("style");
  style.id = "handout-text-css";
  style.textContent = HANDOUT_TEXT_CSS;
  document.head.appendChild(style);
}

/** Handout text, formatted (sdk handoutText: a Markdown subset, never HTML) in the handout's font. */
export function HandoutText({ text, font }: { text: string; font?: string }) {
  const blocks = useMemo(() => parseHandoutText(text), [text]);
  const f = handoutFont(font);
  return (
    <div className="handout-text" style={{ fontFamily: f.family, fontSize: `${f.scale}em` }}>
      {renderHandoutText(blocks, createElement as never, (name, words, key) => createElement(LoreLink, { key, name, words }) as never)}
    </div>
  );
}
