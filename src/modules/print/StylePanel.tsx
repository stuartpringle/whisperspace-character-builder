import { useEffect, useMemo, useRef, useState } from "react";
import {
  CREATOR_KIT_LIVE,
  DEFAULT_MODULE_STYLE,
  MODULE_BORDER_STYLES,
  MODULE_BORDER_STYLE_LABEL,
  MODULE_BOX_ROLES,
  MODULE_FONTS,
  MODULE_OFFICIAL_ART,
  MODULE_PAGE_FIT_LABEL,
  MODULE_HOUSE_STYLES,
  MODULE_TEXT_ROLES,
  MODULE_TEXT_ROLE_HINT,
  MODULE_TEXT_ROLE_LABEL,
  MODULE_STYLE_TEXT_MAX,
  moduleFooterText,
  cleanModuleStyle,
  isModuleImage,
  moduleFileTitle,
  moduleStyleContrastProblems,
  moduleStylePictures,
  withModulePictures,
  moduleFontFileRef,
  moduleStyleFromText,
  moduleStyleToText,
  type ModuleDocument,
  type ModuleBoxBorder,
  type ModuleFile,
  type ModulePageFit,
  type ModuleStyle,
  type ModuleTextRole,
  type ModuleTextStyle,
  type PlatformClient,
} from "@whisperspace/sdk/platform-client";
import { alertDialog } from "../../ui/dialogs";
import { downloadText } from "../../model/csv";
import { PrintDoc } from "./PrintDoc";
import { loadModuleFontFiles } from "./printFonts";
import { usePictureLinks } from "./pictureLinks";

/** A picture for the page art or a border: one of the module's pictures, or official art for that use. */
function PictureSelect(props: { label: string; value: string | null | undefined; pictures: ModuleFile[]; use: "background" | "frame" | "border"; onChange: (fileId: string | null) => void }) {
  return (
    <label>
      {props.label}
      <select value={props.value ?? ""} onChange={(e) => props.onChange(e.target.value || null)}>
        <option value="">None</option>
        {props.pictures.map((f) => <option key={f.id} value={f.id}>{moduleFileTitle(f)}</option>)}
        {MODULE_OFFICIAL_ART.filter((a) => a.use === props.use).map((a) => <option key={a.id} value={`official:${a.id}`}>{a.name} (Whisperspace)</option>)}
      </select>
    </label>
  );
}

/** A few lines in every role, for the preview. */
const SAMPLE: ModuleDocument = {
  title: "Sample",
  byline: "",
  cover: null,
  version: "1.0",
  blocks: [
    { kind: "heading", level: 1, text: "The Dock Job" },
    { kind: "text", role: "caption", text: "By You · One-shot · Enemy tier 1–2 · 3–5 players" },
    { kind: "heading", level: 2, text: "Bay 9" },
    { kind: "text", role: "body", text: "The crew arrives as the night shift changes. **Vex** is waiting by the crane, nervous and late with the payment." },
    { kind: "text", role: "readAloud", text: "Rain hammers the container stacks. Somewhere above you, a crane groans and swings into the dark." },
    { kind: "heading", level: 3, text: "What's really going on" },
    { kind: "text", role: "sidebar", label: "Clue", text: "A torn manifest names a ship that never docked (points to The Hold)." },
    { kind: "statBlock", title: "Vex", anchor: "sample-npc", text: "Tier: 2\nType/Faction: Fixer\n\nWounds: 2 / 2 / 1\nCompetencies:\n- Persuade +3\n- Sneak +2" },
    { kind: "table", title: "Weather", head: ["d6", "Result"], rows: [["1–3", "Rain"], ["4–5", "Fog"], ["6", "Storm"]] },
    { kind: "text", role: "caption", text: "On the map: Docks 3" },
  ],
};

/** The module's print style (module.style): a house style to start from, page setup, each text role, import and export, and a preview. */
export function ModuleStylePanel(props: {
  client: PlatformClient;
  listId: string;
  style: Partial<ModuleStyle> | undefined;
  files: ModuleFile[];
  onChange: (style: ModuleStyle | undefined) => void;
}) {
  const { client, listId, files, onChange } = props;
  const style = useMemo(() => (props.style ? cleanModuleStyle(props.style) : DEFAULT_MODULE_STYLE), [props.style]);
  const fontFiles = files.filter((f) => f.kind === "font");
  const pictures = files.filter((f) => isModuleImage(f.mime));
  const { links: pictureLinks } = usePictureLinks(client, listId, moduleStylePictures(style));
  const contrast = moduleStyleContrastProblems(style);
  const [open, setOpen] = useState<ModuleTextRole | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const [, setFontsLoaded] = useState(0);

  useEffect(() => {
    void loadModuleFontFiles(style, async (id) => {
      const r = await client.getModuleFileLink(listId, id);
      return r.ok ? r.data.url : null;
    }).then(() => setFontsLoaded((n) => n + 1));
  }, [style, client, listId]);

  const set = (next: ModuleStyle) => onChange(cleanModuleStyle(next));
  const setRole = (role: ModuleTextRole, patch: Partial<ModuleTextStyle>) => set({ ...style, roles: { ...style.roles, [role]: { ...style.roles[role], ...patch } } });
  const setBorder = (role: ModuleTextRole, patch: Partial<ModuleBoxBorder>) => setRole(role, { border: { ...style.roles[role].border, ...patch } });
  const setPage = (patch: Partial<ModuleStyle["page"]>) => set({ ...style, page: { ...style.page, ...patch } });

  const importFile = async (file: File) => {
    if (file.size > MODULE_STYLE_TEXT_MAX) return alertDialog({ title: "That file is too big", message: "A style file is a few kilobytes of text." });
    const read = moduleStyleFromText(await file.text(), style);
    // Pictures are this module's files: ones the file names that this module doesn't have are left out.
    const { style: imported, dropped } = withModulePictures(read.style, (id) => pictures.some((f) => f.id === id));
    set(imported);
    const notes = [
      read.unknown.length ? `Some lines weren't understood and were skipped: ${read.unknown.slice(0, 6).join(" · ")}${read.unknown.length > 6 ? " …" : ""}` : null,
      dropped ? `${dropped} picture${dropped === 1 ? " it names isn't" : "s it names aren't"} in this module, so ${dropped === 1 ? "it was" : "they were"} left out: choose pictures under Page art and the boxes.` : null,
    ].filter(Boolean);
    if (notes.length) await alertDialog({ title: `Imported ${imported.name}`, message: notes.join("\n\n") });
  };
  const houseIndex = MODULE_HOUSE_STYLES.findIndex((h) => JSON.stringify(h) === JSON.stringify(style));

  return (
    <div className="module-style-grid">
      <div>
        <div className="inline wrap">
          <label>
            Start from
            <select
              value={houseIndex}
              onChange={(e) => {
                const i = Number(e.target.value);
                if (i >= 0) onChange(i === 0 ? undefined : MODULE_HOUSE_STYLES[i]);
              }}
            >
              {houseIndex < 0 ? <option value={-1}>{style.name} (your own)</option> : null}
              {MODULE_HOUSE_STYLES.map((h, i) => <option key={h.name} value={i}>{h.name}</option>)}
            </select>
          </label>
          <label>
            Name
            <input value={style.name} maxLength={60} onChange={(e) => onChange({ ...style, name: e.target.value })} onBlur={() => set(style)} />
          </label>
        </div>
        <div className="inline wrap">
          <label>
            Paper
            <select value={style.page.size} onChange={(e) => set({ ...style, page: { ...style.page, size: e.target.value as "a4" | "letter" } })}>
              <option value="a4">A4</option>
              <option value="letter">US Letter</option>
            </select>
          </label>
          <label>
            Margin (mm)
            <input type="number" min={5} max={40} value={style.page.margin} onChange={(e) => set({ ...style, page: { ...style.page, margin: Number(e.target.value) } })} />
          </label>
          <label>
            Columns
            <select value={style.page.columns} onChange={(e) => set({ ...style, page: { ...style.page, columns: Number(e.target.value) as 1 | 2 } })}>
              <option value={1}>1</option>
              <option value={2}>2</option>
            </select>
          </label>
          <label>
            Accent
            <input type="color" value={style.accent} onChange={(e) => set({ ...style, accent: e.target.value })} />
          </label>
        </div>
        <div className="inline wrap">
          <label className="inline-check" title={moduleFooterText("Module title", "1.0")}>
            <input type="checkbox" checked={style.page.footer} onChange={(e) => set({ ...style, page: { ...style.page, footer: e.target.checked } })} />
            Footer line on each page (“Made with Whisperspace”)
          </label>
          {CREATOR_KIT_LIVE ? (
            <>
              <label className="inline-check">
                <input type="checkbox" checked={style.page.notice} onChange={(e) => set({ ...style, page: { ...style.page, notice: e.target.checked } })} />
                Licence notice and SRD credit
              </label>
              <label className="inline-check">
                <input type="checkbox" checked={style.page.badge} onChange={(e) => set({ ...style, page: { ...style.page, badge: e.target.checked } })} />
                Show compatibility badge (page 1)
              </label>
            </>
          ) : null}
        </div>

        <h4 className="module-style-subhead">Page art</h4>
        <div className="inline wrap">
          <label className="inline-check">
            <input type="checkbox" checked={!!style.page.color} onChange={(e) => setPage({ color: e.target.checked ? "#fdf6e3" : null })} /> Paper colour
          </label>
          {style.page.color ? (
            <label>
              Colour
              <input type="color" value={style.page.color} onChange={(e) => setPage({ color: e.target.value })} />
            </label>
          ) : null}
        </div>
        <div className="inline wrap">
          <PictureSelect label="Background" value={style.page.image?.fileId} pictures={pictures} use="background" onChange={(fileId) => setPage({ image: fileId ? { fileId, fit: style.page.image?.fit ?? "cover", strength: style.page.image?.strength ?? 25 } : null })} />
          {style.page.image ? (
            <>
              <label>
                Fit
                <select value={style.page.image.fit} onChange={(e) => setPage({ image: { ...style.page.image!, fit: e.target.value as ModulePageFit } })}>
                  {(Object.keys(MODULE_PAGE_FIT_LABEL) as ModulePageFit[]).map((f) => <option key={f} value={f}>{MODULE_PAGE_FIT_LABEL[f]}</option>)}
                </select>
              </label>
              <label title="Behind text, 15–30% keeps it readable">
                Strength {style.page.image.strength}%
                <input type="range" min={0} max={100} step={5} value={style.page.image.strength} onChange={(e) => setPage({ image: { ...style.page.image!, strength: Number(e.target.value) } })} />
              </label>
            </>
          ) : null}
        </div>
        <div className="inline wrap">
          <PictureSelect label="Page 1's own background" value={style.page.firstPageImage?.fileId} pictures={pictures} use="background" onChange={(fileId) => setPage({ firstPageImage: fileId ? { fileId, fit: style.page.firstPageImage?.fit ?? "cover" } : null })} />
          {style.page.firstPageImage ? (
            <label>
              Fit
              <select value={style.page.firstPageImage.fit} onChange={(e) => setPage({ firstPageImage: { ...style.page.firstPageImage!, fit: e.target.value as "cover" | "contain" } })}>
                <option value="cover">{MODULE_PAGE_FIT_LABEL.cover}</option>
                <option value="contain">{MODULE_PAGE_FIT_LABEL.contain}</option>
              </select>
            </label>
          ) : null}
          <PictureSelect label="Frame (over every page)" value={style.page.frame?.fileId} pictures={pictures} use="frame" onChange={(fileId) => setPage({ frame: fileId ? { fileId } : null })} />
        </div>
        <div className="inline wrap">
          <label className="inline-check" title="The cover picture from Details across page 1, with the title and byline">
            <input type="checkbox" checked={style.page.coverPage} onChange={(e) => setPage({ coverPage: e.target.checked })} /> Cover page
          </label>
          <label className="inline-check">
            <input type="checkbox" checked={style.page.sectionBreak === "page"} onChange={(e) => setPage({ sectionBreak: e.target.checked ? "page" : "none" })} /> Start each section on a new page
          </label>
        </div>
        <p className="muted">
          {pictures.length ? "Backgrounds and frames are your module's pictures (upload them under Files). A frame is a PNG with a clear middle, stretched to the paper's edges." : "Upload pictures under Files to use them as a background, a frame or a box border."}{" "}
          The export page can leave the page art out for printing at home.
        </p>
        {contrast.length ? (
          <p className="notice" role="status">
            Hard to read (contrast under 4.5:1 against its box or the paper): {contrast.map((c) => `${MODULE_TEXT_ROLE_LABEL[c.role]} (${c.ratio}:1)`).join(", ")}.
          </p>
        ) : null}

        <div className="module-style-roles">
          {MODULE_TEXT_ROLES.map((role) => {
            const r = style.roles[role];
            return (
              <div key={role}>
                <button type="button" className="link-button" aria-expanded={open === role} onClick={() => setOpen(open === role ? null : role)}>
                  {open === role ? "▾" : "▸"} {MODULE_TEXT_ROLE_LABEL[role]}
                </button>{" "}
                <small className="muted">{r.font.startsWith("file:") ? fontFiles.find((f) => moduleFontFileRef(f.id) === r.font)?.name ?? "Uploaded font" : r.font}, {r.size}pt</small>
                {open === role ? (
                  <div className="module-style-role">
                    <small className="muted" style={{ gridColumn: "1 / -1" }}>{MODULE_TEXT_ROLE_HINT[role]}</small>
                    <label>
                      Font
                      <select value={r.font} onChange={(e) => setRole(role, { font: e.target.value })}>
                        {MODULE_FONTS.map((f) => <option key={f.family} value={f.family}>{f.family}</option>)}
                        {fontFiles.map((f) => <option key={f.id} value={moduleFontFileRef(f.id)}>{moduleFileTitle(f)} (uploaded)</option>)}
                      </select>
                    </label>
                    <label>
                      Size (pt)
                      <input type="number" min={6} max={72} step={0.5} value={r.size} onChange={(e) => setRole(role, { size: Number(e.target.value) })} />
                    </label>
                    <label>
                      Colour
                      <input type="color" value={r.color} onChange={(e) => setRole(role, { color: e.target.value })} />
                    </label>
                    <label>
                      Weight
                      <select value={r.weight} onChange={(e) => setRole(role, { weight: Number(e.target.value) })}>
                        <option value={400}>Regular</option>
                        <option value={700}>Bold</option>
                      </select>
                    </label>
                    <label>
                      Line height
                      <input type="number" min={0.9} max={2.5} step={0.05} value={r.lineHeight} onChange={(e) => setRole(role, { lineHeight: Number(e.target.value) })} />
                    </label>
                    <label>
                      Space before (pt)
                      <input type="number" min={0} max={72} value={r.spaceBefore} onChange={(e) => setRole(role, { spaceBefore: Number(e.target.value) })} />
                    </label>
                    <label>
                      Space after (pt)
                      <input type="number" min={0} max={72} value={r.spaceAfter} onChange={(e) => setRole(role, { spaceAfter: Number(e.target.value) })} />
                    </label>
                    <label className="inline-check">
                      <input type="checkbox" checked={r.italic} onChange={(e) => setRole(role, { italic: e.target.checked })} /> Italic
                    </label>
                    <label className="inline-check">
                      <input type="checkbox" checked={r.uppercase} onChange={(e) => setRole(role, { uppercase: e.target.checked })} /> Capitals
                    </label>
                    <label className="inline-check">
                      <input type="checkbox" checked={!!r.background} onChange={(e) => setRole(role, { background: e.target.checked ? "#f1f5f9" : null })} /> Box
                    </label>
                    {r.background ? (
                      <label>
                        Box colour
                        <input type="color" value={r.background} onChange={(e) => setRole(role, { background: e.target.value })} />
                      </label>
                    ) : null}
                    {(MODULE_BOX_ROLES as readonly ModuleTextRole[]).includes(role) ? (
                      <>
                        <label>
                          Border
                          <select value={r.border.style} onChange={(e) => setBorder(role, { style: e.target.value as ModuleBoxBorder["style"] })} disabled={!!r.borderImage}>
                            {MODULE_BORDER_STYLES.map((b) => <option key={b} value={b}>{MODULE_BORDER_STYLE_LABEL[b]}</option>)}
                          </select>
                        </label>
                        {r.border.style !== "none" && !r.borderImage ? (
                          <>
                            <label>
                              Width (pt)
                              <input type="number" min={0.25} max={6} step={0.25} value={r.border.width} onChange={(e) => setBorder(role, { width: Number(e.target.value) })} />
                            </label>
                            <label className="inline-check">
                              <input type="checkbox" checked={r.border.color === null} onChange={(e) => setBorder(role, { color: e.target.checked ? null : style.accent })} /> Accent colour
                            </label>
                            {r.border.color !== null ? (
                              <label>
                                Border colour
                                <input type="color" value={r.border.color} onChange={(e) => setBorder(role, { color: e.target.value })} />
                              </label>
                            ) : null}
                            {r.border.style !== "bar" ? (
                              <label>
                                {r.border.style === "cut" ? "Cut (pt)" : "Round corners (pt)"}
                                <input type="number" min={0} max={24} step={1} value={r.border.radius} onChange={(e) => setBorder(role, { radius: Number(e.target.value) })} />
                              </label>
                            ) : null}
                          </>
                        ) : null}
                        <PictureSelect label="Border picture" value={r.borderImage?.fileId} pictures={pictures} use="border" onChange={(fileId) => setRole(role, { borderImage: fileId ? { fileId, slice: r.borderImage?.slice ?? 30, width: r.borderImage?.width ?? 12 } : null })} />
                        {r.borderImage ? (
                          <>
                            <label title="How much of the picture, from each edge, is corner (kept as it is); the rest stretches along the sides">
                              Corner (%)
                              <input type="number" min={1} max={50} value={r.borderImage.slice} onChange={(e) => setRole(role, { borderImage: { ...r.borderImage!, slice: Number(e.target.value) } })} />
                            </label>
                            <label>
                              Edge width (pt)
                              <input type="number" min={2} max={48} value={r.borderImage.width} onChange={(e) => setRole(role, { borderImage: { ...r.borderImage!, width: Number(e.target.value) } })} />
                            </label>
                          </>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="inline wrap" style={{ marginTop: 12 }}>
          <button type="button" className="ghost" onClick={() => downloadText(`${style.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "style"}.style.txt`, moduleStyleToText(style), "text/plain;charset=utf-8")}>Export style</button>
          <button type="button" className="ghost" onClick={() => importRef.current?.click()}>Import style…</button>
          <input
            ref={importRef}
            type="file"
            accept=".txt,.json,text/plain,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void importFile(file);
            }}
          />
          {props.style ? <button type="button" className="ghost" onClick={() => onChange(undefined)}>Back to the house style</button> : null}
        </div>
        <p className="muted">
          Fonts here are open-licence fonts that may be embedded in PDFs. To use your own, upload a WOFF2, TTF or OTF file under Files (only fonts whose licence allows embedding).
          The style file is plain text: share it, or keep one for all your modules. It names pictures by file, which belong to this module: in another module, choose them again.
        </p>
      </div>
      <div>
        <div className="module-style-preview" aria-label="Preview">
          <PrintDoc doc={SAMPLE} style={style} imageUrl={(ref) => pictureLinks.get(ref)} />
        </div>
      </div>
    </div>
  );
}
