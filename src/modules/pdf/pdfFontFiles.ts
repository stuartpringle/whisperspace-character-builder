// The bundled fonts' files for PDFs (WOFF, unpacked to TrueType by sfnt.ts): the same fonts and
// weights the print page loads (printFonts.ts), by "family|weight|italic".
import inter_400_normal from "@fontsource/inter/files/inter-latin-400-normal.woff?url";
import inter_400_italic from "@fontsource/inter/files/inter-latin-400-italic.woff?url";
import inter_700_normal from "@fontsource/inter/files/inter-latin-700-normal.woff?url";
import inter_700_italic from "@fontsource/inter/files/inter-latin-700-italic.woff?url";
import ibm_plex_sans_400_normal from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff?url";
import ibm_plex_sans_400_italic from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-italic.woff?url";
import ibm_plex_sans_700_normal from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff?url";
import ibm_plex_sans_700_italic from "@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-italic.woff?url";
import source_serif_4_400_normal from "@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff?url";
import source_serif_4_400_italic from "@fontsource/source-serif-4/files/source-serif-4-latin-400-italic.woff?url";
import source_serif_4_700_normal from "@fontsource/source-serif-4/files/source-serif-4-latin-700-normal.woff?url";
import source_serif_4_700_italic from "@fontsource/source-serif-4/files/source-serif-4-latin-700-italic.woff?url";
import eb_garamond_400_normal from "@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff?url";
import eb_garamond_400_italic from "@fontsource/eb-garamond/files/eb-garamond-latin-400-italic.woff?url";
import eb_garamond_700_normal from "@fontsource/eb-garamond/files/eb-garamond-latin-700-normal.woff?url";
import eb_garamond_700_italic from "@fontsource/eb-garamond/files/eb-garamond-latin-700-italic.woff?url";
import antonio_400_normal from "@fontsource/antonio/files/antonio-latin-400-normal.woff?url";
import antonio_700_normal from "@fontsource/antonio/files/antonio-latin-700-normal.woff?url";
import orbitron_400_normal from "@fontsource/orbitron/files/orbitron-latin-400-normal.woff?url";
import orbitron_700_normal from "@fontsource/orbitron/files/orbitron-latin-700-normal.woff?url";
import share_tech_mono_400_normal from "@fontsource/share-tech-mono/files/share-tech-mono-latin-400-normal.woff?url";
import vt323_400_normal from "@fontsource/vt323/files/vt323-latin-400-normal.woff?url";
import special_elite_400_normal from "@fontsource/special-elite/files/special-elite-latin-400-normal.woff?url";
import caveat_400_normal from "@fontsource/caveat/files/caveat-latin-400-normal.woff?url";
import caveat_700_normal from "@fontsource/caveat/files/caveat-latin-700-normal.woff?url";

export const PDF_FONT_URLS: Record<string, string> = {
  "Inter|400|false": inter_400_normal,
  "Inter|400|true": inter_400_italic,
  "Inter|700|false": inter_700_normal,
  "Inter|700|true": inter_700_italic,
  "IBM Plex Sans|400|false": ibm_plex_sans_400_normal,
  "IBM Plex Sans|400|true": ibm_plex_sans_400_italic,
  "IBM Plex Sans|700|false": ibm_plex_sans_700_normal,
  "IBM Plex Sans|700|true": ibm_plex_sans_700_italic,
  "Source Serif 4|400|false": source_serif_4_400_normal,
  "Source Serif 4|400|true": source_serif_4_400_italic,
  "Source Serif 4|700|false": source_serif_4_700_normal,
  "Source Serif 4|700|true": source_serif_4_700_italic,
  "EB Garamond|400|false": eb_garamond_400_normal,
  "EB Garamond|400|true": eb_garamond_400_italic,
  "EB Garamond|700|false": eb_garamond_700_normal,
  "EB Garamond|700|true": eb_garamond_700_italic,
  "Antonio|400|false": antonio_400_normal,
  "Antonio|700|false": antonio_700_normal,
  "Orbitron|400|false": orbitron_400_normal,
  "Orbitron|700|false": orbitron_700_normal,
  "Share Tech Mono|400|false": share_tech_mono_400_normal,
  "VT323|400|false": vt323_400_normal,
  "Special Elite|400|false": special_elite_400_normal,
  "Caveat|400|false": caveat_400_normal,
  "Caveat|700|false": caveat_700_normal,
};
