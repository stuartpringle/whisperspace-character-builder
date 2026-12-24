// CSV of a module's writing, to draft or rework it in a spreadsheet: one row per part, with columns
// "Section", "Part", "Name", "Text", "Leads to" and "Id".
//   - Rows without a Section: the Synopsis, the Background, each Hook, and each lore entry: "Lore" (for the
//     GM) or "Known lore" (players may read it), with its Name and Text.
//   - A section's rows, in order: "Section" (the section itself), then "Notes", "Read aloud",
//     "Clue" (Leads to: the section it points at), "Lead" (Text: "if …", Leads to: the section),
//     NPC / Homebrew / Rules (Text: the entry's name, Id: its id), "File" (Text: its title, Id: its id).
// Reading it back changes the draft only (the save bar saves it): a section with the same title as
// one of yours is rewritten in place (so its clues, map pins and campaign progress keep their ids),
// new titles are added at the end, and no section is taken out. Lore goes the same way, by Id or Name. Entries it names that aren't in the
// module yet are found like a contents CSV (the rules, your NPCs and homebrew) and added.
// Clocks, details and the look aren't in it.
import {
  LORE_MAX,
  LORE_NAME_MAX,
  LORE_TEXT_MAX,
  MODULE_SECTIONS_MAX,
  moduleMemberKey,
  newModuleId,
  type LoreEntry,
  type ModuleBlock,
  type ModuleDetails,
  type ModuleFile,
  type ModuleHook,
  type ModuleLead,
  type ModuleSection,
} from "@whisperspace/sdk/platform-client";
import { parseCsv, toCsv } from "../model/csv";
import { contentsLookup, contentsTypeLabel, type ContentsEntry } from "../bestiary/contentsCsv";

const COL = { section: "Section", part: "Part", name: "Name", text: "Text", to: "Leads to", id: "Id" } as const;
const PART = { synopsis: "Synopsis", background: "Background", hook: "Hook", section: "Section", text: "Notes", readAloud: "Read aloud", clue: "Clue", lead: "Lead", file: "File", shop: "Shop", lore: "Lore", knownLore: "Known lore" } as const;
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Does this header row look like a module CSV (Section and Part)? */
export function isModuleCsvHeader(head: string[]): boolean {
  const cols = new Set(head.map(norm));
  return cols.has("section") && cols.has("part");
}

const fileLabel = (f: ModuleFile) => f.title || f.name;

/** The module's writing as CSV; `members` names the entries its sections use. */
export function moduleToCsv(module: ModuleDetails, members: ContentsEntry[]): string {
  const name = new Map(members.map((m) => [moduleMemberKey(m), m.name] as const));
  const files = new Map((module.files ?? []).map((f) => [f.id, f] as const));
  const title = new Map(module.sections.map((s) => [s.id, s.title] as const));
  const rows: string[][] = [];
  if (module.synopsis) rows.push(["", PART.synopsis, module.synopsis, "", ""]);
  if (module.background) rows.push(["", PART.background, module.background, "", ""]);
  for (const hook of module.hooks ?? []) rows.push(["", PART.hook, hook.text, "", ""]);
  for (const s of module.sections) {
    rows.push([s.title, PART.section, "", "", ""]);
    for (const b of s.blocks) {
      if (b.type === "text") rows.push([s.title, PART.text, b.text, "", ""]);
      else if (b.type === "readAloud") rows.push([s.title, PART.readAloud, b.text, "", ""]);
      else if (b.type === "clue") rows.push([s.title, PART.clue, b.text, b.to ? title.get(b.to) ?? "" : "", ""]);
      else if (b.type === "member") rows.push([s.title, contentsTypeLabel(b.member.type), name.get(moduleMemberKey(b.member)) ?? b.member.id, "", b.member.id]);
      else if (b.type === "file") {
        const file = files.get(b.fileId);
        rows.push([s.title, PART.file, file ? fileLabel(file) : "", "", b.fileId]);
      } else if (b.type === "merchant") rows.push([s.title, PART.shop, "", "", b.merchantId]);
    }
    for (const lead of s.leads ?? []) rows.push([s.title, PART.lead, lead.if ?? "", title.get(lead.to) ?? "", ""]);
  }
  // The Name column is the lore's alone.
  const lore = (module.lore ?? []).map((l) => ["", l.shown ? PART.knownLore : PART.lore, l.name, l.text ?? "", "", l.id]);
  return toCsv([[COL.section, COL.part, COL.name, COL.text, COL.to, COL.id], ...rows.map(([section, part, ...rest]) => [section, part, "", ...rest]), ...lore]);
}

export type ModuleCsvImport = {
  module: ModuleDetails;
  /** Lore entries it added or changed. */
  lore: number;
  /** Entries its sections use that the module didn't hold yet (add them with the draft). */
  newMembers: ContentsEntry[];
  added: number;
  rewritten: number;
  problems: string[];
};

type PendingSection = { title: string; blocks: ModuleBlock[]; leads: Array<{ line: number; to: string; if?: string }>; clueTargets: Map<string, { line: number; to: string }> };

/**
 * The draft with a module CSV read into it. `members`: what the module holds now; `known`: where
 * entries it doesn't hold yet are looked for (the rules, your NPCs and homebrew).
 */
export function csvToModule(text: string, module: ModuleDetails, members: ContentsEntry[], known: ContentsEntry[]): ModuleCsvImport {
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch (err) {
    return { module, newMembers: [], added: 0, rewritten: 0, lore: 0, problems: [String((err as Error).message)] };
  }
  return tableToModule(table, module, members, known);
}

export function tableToModule(table: string[][], module: ModuleDetails, members: ContentsEntry[], known: ContentsEntry[]): ModuleCsvImport {
  const nothing = (problem: string): ModuleCsvImport => ({ module, newMembers: [], added: 0, rewritten: 0, lore: 0, problems: [problem] });
  const [head, ...body] = table;
  if (!head) return nothing("The file is empty.");
  if (!isModuleCsvHeader(head)) return nothing('No "Section" and "Part" columns: export the module as CSV to see the columns it uses.');
  const index = new Map(head.map((h, i) => [norm(h), i] as const));
  const problems: string[] = [];
  const memberKeys = new Set(members.map(moduleMemberKey));
  const lookup = contentsLookup([...members, ...known]);
  const newMembers = new Map<string, ContentsEntry>();
  const files = module.files ?? [];
  // What sections use from the module's places (and shops): a row with its id keeps it as it is.
  const kept = new Map<string, ModuleBlock>(module.sections.flatMap((s) =>
    s.blocks.flatMap((b): Array<[string, ModuleBlock]> => (b.type === "merchant" ? [[b.merchantId, b]] : b.type === "member" && b.place ? [[b.member.id, b]] : b.type === "file" && b.place ? [[b.fileId, b]] : []))
  ));

  let synopsis: string | undefined;
  let background: string | undefined;
  const hooks: string[] = [];
  const lore = (module.lore ?? []).map((l) => ({ ...l }));
  const loreRows = new Set<LoreEntry>();
  const sections = new Map<string, PendingSection>();

  body.forEach((cells, i) => {
    const line = i + 2;
    const cell = (col: string) => {
      const at = index.get(norm(col));
      return at === undefined ? "" : (cells[at] ?? "").trim();
    };
    const sectionTitle = cell(COL.section);
    const partRaw = cell(COL.part);
    const part = norm(partRaw);
    const text = cell(COL.text);
    const fail = (why: string) => problems.push(`Row ${line}${sectionTitle ? ` (${sectionTitle})` : ""}: ${why}`);

    if (!sectionTitle) {
      if (part === norm(PART.synopsis)) synopsis = text;
      else if (part === norm(PART.background)) background = text;
      else if (part === norm(PART.hook)) {
        if (text) hooks.push(text);
      } else if (part === norm(PART.lore) || part === norm(PART.knownLore)) {
        const name = cell(COL.name).slice(0, LORE_NAME_MAX);
        if (!name) return fail("Lore needs a Name.");
        const next = { name, shown: part === norm(PART.knownLore), ...(text ? { text: text.slice(0, LORE_TEXT_MAX) } : {}) };
        if (text.length > LORE_TEXT_MAX) fail(`"${name}" is cut to ${LORE_TEXT_MAX} characters.`);
        const id = cell(COL.id);
        const old = lore.find((l) => id && l.id === id) ?? lore.find((l) => norm(l.name) === norm(name));
        if (old && loreRows.has(old)) return fail(`"${name}" is there twice: the first one counts.`);
        if (!old && lore.length >= LORE_MAX) return fail(`"${name}" isn't added: a module holds up to ${LORE_MAX} lore entries.`);
        const entry: LoreEntry = { id: old?.id ?? newModuleId(), ...next };
        if (old) lore[lore.indexOf(old)] = entry;
        else lore.push(entry);
        loreRows.add(entry);
      } else if (partRaw || text) fail(`"${partRaw || text}" needs a Section (only Synopsis, Background, Hook and Lore rows go without one).`);
      return;
    }
    let section = sections.get(norm(sectionTitle));
    if (!section) {
      section = { title: sectionTitle, blocks: [], leads: [], clueTargets: new Map() };
      sections.set(norm(sectionTitle), section);
    }
    const to = cell(COL.to);
    if (!part || part === norm(PART.section)) return;
    if (part === norm(PART.text) || part === "text" || part === "gm notes") {
      if (text) section.blocks.push({ id: newModuleId(), type: "text", text });
    } else if (part === norm(PART.readAloud) || part === "read-aloud") {
      if (text) section.blocks.push({ id: newModuleId(), type: "readAloud", text });
    } else if (part === norm(PART.clue)) {
      if (!text) return fail("A clue needs its text.");
      const id = newModuleId();
      section.blocks.push({ id, type: "clue", text });
      if (to) section.clueTargets.set(id, { line, to });
    } else if (part === norm(PART.lead)) {
      if (!to) return fail('A lead needs the section it goes to, under "Leads to".');
      section.leads.push({ line, to, if: text || undefined });
    } else if (kept.has(cell(COL.id))) {
      section.blocks.push({ ...kept.get(cell(COL.id))!, id: newModuleId() });
    } else if (part === norm(PART.shop)) {
      fail("Shops are added in the module's editor.");
    } else if (part === norm(PART.file) || part === "picture" || part === "map") {
      const id = cell(COL.id);
      const file = files.find((f) => f.id === id) ?? files.find((f) => norm(fileLabel(f)) === norm(text) || norm(f.name) === norm(text));
      if (!file) return fail(`No file "${text || id}" in the module: upload it under Files first.`);
      section.blocks.push({ id: newModuleId(), type: "file", fileId: file.id });
    } else {
      const found = lookup({ name: text, id: cell(COL.id), type: partRaw, kind: "" });
      if ("error" in found) return fail(/isn't NPC, Homebrew or Rules/.test(found.error) ? `Part "${partRaw}" isn't one this CSV uses (Section, Notes, Read aloud, Clue, Lead, File, NPC, Homebrew, Rules).` : found.error);
      const { entry } = found;
      const key = moduleMemberKey(entry);
      if (!memberKeys.has(key)) newMembers.set(key, entry);
      section.blocks.push({ id: newModuleId(), type: "member", member: { type: entry.type, id: entry.id } });
    }
  });

  // Sections: yours with the same title are rewritten in place (keeping their ids, and the ids of
  // blocks that didn't change); the others are added at the end, up to the limit.
  const out = module.sections.map((s) => ({ ...s }));
  const byTitle = new Map(out.map((s, i) => [norm(s.title), i] as const));
  let added = 0;
  let rewritten = 0;
  const pendingIds = new Map<PendingSection, string>();
  for (const pending of sections.values()) {
    const at = byTitle.get(norm(pending.title));
    if (at !== undefined && !pending.blocks.length && !pending.leads.length) {
      pendingIds.set(pending, out[at].id); // only its title row: left as it is
      continue;
    } else if (at !== undefined) {
      const old = out[at];
      out[at] = { ...old, blocks: keepBlockIds(old.blocks, pending.blocks) };
      pendingIds.set(pending, old.id);
      rewritten += 1;
    } else if (out.length >= MODULE_SECTIONS_MAX) {
      problems.push(`"${pending.title}" isn't added: a module holds up to ${MODULE_SECTIONS_MAX} sections.`);
    } else {
      const section: ModuleSection = { id: newModuleId(), title: pending.title, blocks: pending.blocks };
      out.push(section);
      byTitle.set(norm(pending.title), out.length - 1);
      pendingIds.set(pending, section.id);
      added += 1;
    }
  }
  // Leads and clue targets name sections by title: any section of the module, old or new.
  const idOf = (title: string) => {
    const at = byTitle.get(norm(title));
    return at === undefined ? undefined : out[at].id;
  };
  for (const [pending, sectionId] of pendingIds) {
    const at = out.findIndex((s) => s.id === sectionId);
    if (!pending.blocks.length && !pending.leads.length && module.sections.some((s) => s.id === sectionId)) continue;
    const section = out[at];
    const leads: ModuleLead[] = [];
    for (const lead of pending.leads) {
      const to = idOf(lead.to);
      if (!to) problems.push(`Row ${lead.line} (${pending.title}): no section called "${lead.to}" to lead to.`);
      else leads.push(lead.if ? { to, if: lead.if } : { to });
    }
    const targets = new Map<string, string>(); // a pending clue's id → its section
    for (const [clueId, target] of pending.clueTargets) {
      const to = idOf(target.to);
      if (!to) problems.push(`Row ${target.line} (${pending.title}): no section called "${target.to}" for the clue to point at.`);
      else targets.set(clueId, to);
    }
    // keepBlockIds may have swapped a clue's id for the old one: match them up by position.
    const pendingClues = pending.blocks.filter((b) => b.type === "clue");
    const clues = section.blocks.filter((b) => b.type === "clue");
    out[at] = {
      ...section,
      blocks: section.blocks.map((b) => {
        if (b.type !== "clue") return b;
        const to = targets.get(pendingClues[clues.indexOf(b)]?.id ?? "");
        const { to: _old, ...rest } = b;
        return to ? { ...rest, to } : rest;
      }),
      ...(leads.length ? { leads } : { leads: undefined }),
    };
    if (!leads.length) delete out[at].leads;
  }

  const usesPaths = out.some((s) => s.leads?.length || s.blocks.some((b) => b.type === "clue"));
  const tools = usesPaths && !(module.tools ?? []).includes("paths") ? [...(module.tools ?? []), "paths" as const] : module.tools;
  const next: ModuleDetails = { ...module, sections: out, ...(tools ? { tools } : {}) };
  if (synopsis !== undefined) next.synopsis = synopsis || undefined;
  if (background !== undefined) next.background = background || undefined;
  if (loreRows.size) next.lore = lore;
  if (hooks.length) next.hooks = keepHooks(module.hooks ?? [], hooks);
  const before = new Map((module.lore ?? []).map((l) => [l.id, l] as const));
  const changedLore = [...loreRows].filter((l) => { const b = before.get(l.id); return !b || b.name !== l.name || (b.text ?? "") !== (l.text ?? "") || b.shown !== l.shown; }).length;
  for (const key of ["synopsis", "background"] as const) if (next[key] === undefined) delete next[key];
  return { module: next, newMembers: [...newMembers.values()], added, rewritten, lore: changedLore, problems };
}

/** The new blocks, each taking the id of an old block that's the same (so clue progress and links keep working). */
function keepBlockIds(old: ModuleBlock[], blocks: ModuleBlock[]): ModuleBlock[] {
  const sig = (b: ModuleBlock) =>
    b.type === "member" ? `member:${moduleMemberKey(b.member)}` : b.type === "file" ? `file:${b.fileId}` : b.type === "merchant" ? `merchant:${b.merchantId}` : `${b.type}:${norm(b.text)}`;
  const free = new Map<string, ModuleBlock[]>();
  for (const b of old) free.set(sig(b), [...(free.get(sig(b)) ?? []), b]);
  return blocks.map((b) => {
    const match = free.get(sig(b))?.shift();
    if (!match) return b;
    // A file block keeps how it was shown; a clue keeps its id (its target is set afterwards).
    return match.type === "file" && b.type === "file" ? { ...b, id: match.id, ...(match.display ? { display: match.display } : {}) } : { ...b, id: match.id };
  });
}

/** Hooks with these texts, keeping the id and handout of a hook whose text is the same. */
function keepHooks(old: ModuleHook[], texts: string[]): ModuleHook[] {
  const free = [...old];
  return texts.map((text) => {
    const at = free.findIndex((h) => norm(h.text) === norm(text));
    if (at < 0) return { id: newModuleId(), text };
    const [match] = free.splice(at, 1);
    return { ...match, text };
  });
}
