import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyCampaignState, type Campaign, type HomebrewItem } from "@whisperspace/sdk/platform-client";
import { partyCatalog, shopCatalog } from "../src/campaigns/partyCatalog";
import { campaignToMarkdown } from "../src/campaigns/campaignExport";
import type { GearData } from "../src/model/gearCatalog";

const gear = {
  weapons: { weapons: [{ id: "pistol", name: "Pistol", cost: 300 }, { id: "hb-x", name: "Mine", homebrew: { id: "x" } }] },
  armour: { armor: [{ id: "flak", name: "Flak Jacket", cost: 500 }] },
  items: { items: [{ name: "Basic Medkit", cost: 50 }] },
  cyberware: { cyberware: [{ name: "Eye", cost: 2000 }] },
  narcotics: { narcotics: [] },
  hacking: { rigs: [{ name: "Deck", cost: 900 }], software: [] },
} as unknown as GearData;

test("party catalogue: official gear as loot items, homebrew with its entry (once, not from the merged catalogue)", () => {
  const homebrew = [{ id: "x", kind: "weapon", name: "Mine", entry: { name: "Mine", cost: 10 } }, { id: "f", kind: "feat", name: "A feat", entry: { name: "A feat" } }] as unknown as HomebrewItem[];
  const entries = partyCatalog(gear, homebrew);
  assert.deepEqual(entries.map((e) => [e.label, e.group, e.item.kind, e.item.ref, e.item.gearType ?? null]), [
    ["Pistol", "Weapons", "weapon", "pistol", null],
    ["Flak Jacket", "Armour", "armour", "flak", null],
    ["Basic Medkit", "Items", "gear", "Basic Medkit", "item"],
    ["Eye", "Cyberware", "gear", "Eye", "cyberware"],
    ["Deck", "Hacking gear", "gear", "Deck", "hacker_gear"],
    ["Mine (homebrew)", "Homebrew · Weapons", "weapon", "hb-x", null],
  ]);
  assert.deepEqual(entries.at(-1)!.item.homebrew, { id: "x", entry: { name: "Mine", cost: 10 } });
  assert.deepEqual(shopCatalog(entries)[0], { category: "weapon", name: "Pistol", cost: 300 });
});

test("campaign Markdown: the party, lore and merchants; lore links as their words", () => {
  const state = emptyCampaignState();
  state.party = { credits: 1200, items: [{ id: "a", kind: "gear", name: "Medkit", quantity: 2 }], ship: { name: "Gull" }, history: [] };
  state.lore = [{ id: "l", name: "The Drift", text: "Ask [[Vex Morrow|Vex]].", shown: true }];
  state.merchants = [{ id: "m", name: "Maro's", shown: true, shop: { mode: "buy", pricePercent: 120, sellPercent: 100, hiddenCategories: [], hiddenItems: [], maxCost: 0 } }];
  const md = campaignToMarkdown({ name: "Neon Tide", description: "Meet at [[The Drift]].", state } as unknown as Campaign);
  assert.match(md, /Meet at The Drift\./);
  assert.match(md, /Credits: 1,200 cr\n\n- Medkit ×2\n\nShip: \*\*Gull\*\*/);
  assert.match(md, /- \*\*The Drift\*\*\n\n {2}Ask Vex\./);
  assert.match(md, /- \*\*Maro's\*\* \(Prices 120%\)/);
});
