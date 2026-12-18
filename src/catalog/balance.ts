// Balance hints for the homebrew editor: advice only, never a rule. Compares an entry with official
// ones of its kind (weapons: of the same class) on the stats that make it stronger or weaker.
import type { HomebrewKind } from "../model/homebrew";

export type BalanceStat = { key: string; label: string; better: "higher" | "lower" };

const bulk: BalanceStat = { key: "bulk", label: "Bulk", better: "lower" };

/** The stats that make an entry better or worse, per kind (cost is compared on its own). */
export const BALANCE_STATS: Record<HomebrewKind, BalanceStat[]> = {
  weapon: [
    { key: "damage", label: "Dmg", better: "higher" },
    { key: "useDC", label: "DC", better: "lower" },
    { key: "ammo", label: "Ammo", better: "higher" },
    bulk,
  ],
  armour: [
    { key: "protection", label: "Prot", better: "higher" },
    { key: "durability", label: "Dur", better: "higher" },
    bulk,
  ],
  item: [bulk],
  cyberware: [{ key: "installationDifficulty", label: "Install DC", better: "lower" }, bulk],
  narcotic: [
    { key: "uses", label: "Uses", better: "higher" },
    { key: "addictionScore", label: "Addiction", better: "lower" },
    bulk,
  ],
  rig: [
    { key: "systemTierAccess", label: "Sys tier", better: "higher" },
    { key: "maxSoftwareTier", label: "Max SW", better: "higher" },
    bulk,
  ],
  software: [{ key: "tier", label: "Tier", better: "higher" }],
  feat: [],
  nanomancy: [],
  empathy: [],
  pregen: [],
  loottable: [],
  encounter: [],
  handout: [],
  rolltable: [],
};

type Entry = Record<string, unknown>;
const numberOf = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};
/** A stat as a number; a stat the entry doesn't have counts as 0 (a melee weapon's ammo). */
const statOf = (e: Entry, key: string) => numberOf(e[key]) ?? 0;

/** Whether a's stats are at least as good as b's everywhere (and strictly better somewhere). */
function compareStats(a: Entry, b: Entry, stats: BalanceStat[]): { atLeast: boolean; better: boolean } {
  let atLeast = true;
  let better = false;
  for (const s of stats) {
    const diff = (statOf(a, s.key) - statOf(b, s.key)) * (s.better === "higher" ? 1 : -1);
    if (diff < 0) atLeast = false;
    if (diff > 0) better = true;
  }
  return { atLeast, better };
}

/** "higher than every official one" when a number field is outside the official range. */
export function outOfRange(official: Entry[], key: string, value: unknown): string | null {
  const v = numberOf(value);
  if (v === null) return null;
  const values = official.map((e) => numberOf(e[key])).filter((n): n is number => n !== null);
  if (!values.length) return null;
  if (v > Math.max(...values)) return key === "cost" ? "dearer than every official one" : "higher than every official one";
  if (v < Math.min(...values)) return key === "cost" ? "cheaper than every official one" : "lower than every official one";
  return null;
}

export type BalanceReport = {
  stats: BalanceStat[];
  /** The official entries nearest in cost (up to 3), for a side-by-side look. */
  nearest: Entry[];
  /** Warnings: the entry beats an official one in every way for no more credits. */
  warnings: string[];
  /** Notes: an official one is as good in every way and cheaper (fine for flavour, but worth knowing). */
  notes: string[];
};

const cr = (n: number) => `${n.toLocaleString()} cr`;

/** How a (form) entry compares with official ones: nearest by cost, and dominance either way. */
export function balanceReport(kind: HomebrewKind, entry: Entry, official: Entry[]): BalanceReport | null {
  const stats = BALANCE_STATS[kind];
  if (!stats.length || !official.length) return null;
  const cost = numberOf(entry.cost);
  const priced = official.filter((o) => numberOf(o.cost) !== null);
  const nearest = cost === null ? [] : [...priced].sort((a, b) => Math.abs(numberOf(a.cost)! - cost) - Math.abs(numberOf(b.cost)! - cost)).slice(0, 3);

  const warnings: string[] = [];
  const notes: string[] = [];
  // Only compare once the stats that matter are filled in.
  const filled = stats.some((s) => numberOf(entry[s.key]) !== null);
  if (cost !== null && filled) {
    // The dearest official entry this one beats outright, for the same or fewer credits.
    const beaten = priced
      .filter((o) => numberOf(o.cost)! >= cost)
      .filter((o) => {
        const c = compareStats(entry, o, stats);
        return c.atLeast && (c.better || numberOf(o.cost)! > cost);
      })
      .sort((a, b) => numberOf(b.cost)! - numberOf(a.cost)!)[0];
    if (beaten) {
      const oc = numberOf(beaten.cost)!;
      warnings.push(
        `Better than or equal to ${beaten.name} (${cr(oc)}) on every stat, ${oc === cost ? "for the same price" : `for ${cr(oc - cost)} less`}. Consider raising the cost or trimming a stat.`
      );
    }
    // The cheapest official entry that is as good in every way and no dearer.
    const outclassed = priced
      .filter((o) => numberOf(o.cost)! <= cost)
      .filter((o) => {
        const c = compareStats(o, entry, stats);
        return c.atLeast && (c.better || numberOf(o.cost)! < cost);
      })
      .sort((a, b) => numberOf(a.cost)! - numberOf(b.cost)!)[0];
    if (outclassed && !beaten) {
      notes.push(`${outclassed.name} (${cr(numberOf(outclassed.cost)!)}) is as good on every stat and costs no more, so make sure the keywords or effect earn the price.`);
    }
  }
  return { stats, nearest, warnings, notes };
}
