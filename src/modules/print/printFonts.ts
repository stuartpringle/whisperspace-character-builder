// The fonts a module's print style can use (sdk MODULE_FONTS), bundled so print and the style
// preview show them; all are open-licence fonts that allow embedding in a PDF.
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-400-italic.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-400-italic.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import "@fontsource/source-serif-4/latin-400.css";
import "@fontsource/source-serif-4/latin-400-italic.css";
import "@fontsource/source-serif-4/latin-700.css";
import "@fontsource/antonio/latin-400.css";
import "@fontsource/antonio/latin-700.css";
import "@fontsource/share-tech-mono/latin-400.css";
import "@fontsource/eb-garamond/latin-400.css";
import "@fontsource/eb-garamond/latin-400-italic.css";
import "@fontsource/eb-garamond/latin-700.css";
import "@fontsource/orbitron/latin-400.css";
import "@fontsource/orbitron/latin-700.css";
import "@fontsource/vt323/latin-400.css";
import "@fontsource/special-elite/latin-400.css";
import "@fontsource/caveat/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import { moduleFontFileId, type ModuleStyle } from "@whisperspace/sdk/platform-client";

/** The module font files a style uses, loaded as "ws-font-<id>" from their links; resolves when ready (or failed). */
export async function loadModuleFontFiles(style: ModuleStyle, link: (fileId: string) => Promise<string | null>): Promise<void> {
  const ids = [...new Set(Object.values(style.roles).map((r) => moduleFontFileId(r.font)).filter((id): id is string => !!id))];
  await Promise.all(
    ids.map(async (id) => {
      const family = `ws-font-${id}`;
      if ([...document.fonts].some((f) => f.family.replace(/"/g, "") === family)) return;
      const url = await link(id);
      if (!url) return;
      try {
        const face = new FontFace(family, `url("${url}")`);
        document.fonts.add(await face.load());
      } catch {
        // The fallback font shows instead.
      }
    })
  );
}
