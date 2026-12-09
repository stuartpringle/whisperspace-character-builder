import { empathFeatName, empathPathForFeat } from "@whisperspace/sdk";
// Character-creation tables read from the rules API's rules.json (chapters of paragraphs and
// tables): backgrounds, motivations and the feat list.

export type BackgroundOption = { name: string; description: string };
export type MotivationOption = { name: string };
export type FeatOption = { category: string; name: string; requirement: string; description: string };

/**
 * Flat gameplay effects of rules feats, keyed by lower-case feat name. Most feats are situational
 * (bonus dice, reactions, rerolls) and stay as text; only flat bonuses belong here.
 */
export const RULES_FEAT_EFFECTS: Record<string, string[]> = {
  "military discipline": ["cool_under_fire+1"],
};

/**
 * A rules (or homebrew) feat as a sheet feat: the requirement kept in the description, flat effects
 * applied (a homebrew feat's own effects, else the rules feat's known ones).
 */
export function featFromOption(option: FeatOption & { gameplayEffects?: string[] }): { name: string; description: string; gameplayEffects: string[] } {
  const requirement = option.requirement ? `Requires: ${option.requirement}. ` : "";
  return {
    name: option.name,
    description: `${requirement}${option.description}`,
    gameplayEffects: option.gameplayEffects?.length
      ? [...option.gameplayEffects]
      : [...(RULES_FEAT_EFFECTS[option.name.trim().toLowerCase()] ?? [])],
  };
}

export type RulesTables = {
  backgrounds: BackgroundOption[];
  motivations: MotivationOption[];
  feats: FeatOption[];
};

type Cell = { text?: string } | undefined;
const cellText = (cell: Cell) => cell?.text?.trim() ?? "";

export function parseRulesTables(data: unknown): RulesTables {
  const out: RulesTables = { backgrounds: [], motivations: [], feats: [] };
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    const block = node as { type?: string; rows?: unknown };
    if (block.type === "table" && Array.isArray(block.rows)) {
      const rows = block.rows as Cell[][];
      const headerCells = (rows[0] ?? []).map((cell) => cellText(cell).toLowerCase());
      const header = headerCells.join("|");
      if (header.includes("backgrounds")) {
        for (const row of rows.slice(2)) {
          const name = cellText(row?.[1]);
          if (name) out.backgrounds.push({ name, description: cellText(row?.[2]) });
        }
      }
      if (header.includes("motivations")) {
        for (const row of rows.slice(2)) {
          const name = cellText(row?.[1]);
          if (name && !name.toLowerCase().startsWith("roll twice")) out.motivations.push({ name });
        }
      }
      if (headerCells[0] === "category" && headerCells[1] === "feat name") {
        // Category is only written on the first row of each group; unnamed rows are placeholders.
        let category = "";
        for (const row of rows.slice(1)) {
          category = cellText(row?.[0]) || category;
          const name = cellText(row?.[1]);
          // Empath feats are "Empath: Reader" etc., as the Empaths chapter names them.
          const empathPath = category.toLowerCase() === "empathy" ? empathPathForFeat(name) : undefined;
          const featName = empathPath ? empathFeatName(empathPath) : name;
          if (name) out.feats.push({ category, name: featName, requirement: cellText(row?.[2]), description: cellText(row?.[3]) });
        }
      }
    }
    Object.values(node).forEach(walk);
  };
  walk(data);
  return out;
}
