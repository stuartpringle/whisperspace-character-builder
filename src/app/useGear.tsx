import { useMemo, useState } from "react";
import type { AttributeKey, CharacterSheet } from "../model/character";
import { type GearType, type GearData, type GearAcquisitionMode } from "../model/gearCatalog";
import type { CatalogEntry } from "../ui/CatalogBrowser";
import { withArmours } from "../model/armour";
import type { Armour } from "../model/character";

/** Equipment step state and actions: weapons, armour and inventory, buying from the catalog, credits. */
export function useGear(deps: {
  sheet: CharacterSheet;
  gearData: GearData | null;
  skillLabelById: Record<string, string>;
  updateSheet: (next: CharacterSheet | ((prev: CharacterSheet) => CharacterSheet)) => void;
  armourCollection: Armour[];
  activeArmour: Armour | undefined;
}) {
  const { sheet, gearData, skillLabelById, updateSheet, armourCollection, activeArmour } = deps;
  const [creditsAdjustAmount, setCreditsAdjustAmount] = useState<number>(0);
  const [gearPickType, setGearPickType] = useState<GearType>("item");
  const [gearAcquisitionMode, setGearAcquisitionMode] = useState<GearAcquisitionMode>("buy");
  const [gearActionError, setGearActionError] = useState<string>("");
  const [customGearType, setCustomGearType] = useState<GearType>("item");
  const [inventoryExpanded, setInventoryExpanded] = useState<Record<string, boolean>>({});
  const [weaponExpanded, setWeaponExpanded] = useState<Record<string, boolean>>({});
  const [armourExpanded, setArmourExpanded] = useState<Record<string, boolean>>({});
  const gearTotals = useMemo(() => {
    const inventory = sheet.inventory ?? [];
    const weapons = sheet.weapons ?? [];
    const armour = sheet.armour;
    const invBulk = inventory.reduce((sum, item) => {
      const bulk = typeof item.bulk === "number" ? item.bulk : 0;
      const qty = typeof item.quantity === "number" ? item.quantity : 1;
      return sum + bulk * Math.max(1, qty);
    }, 0);
    const invCost = inventory.reduce((sum, item) => {
      const cost = typeof item.cost === "number" ? item.cost : 0;
      const qty = typeof item.quantity === "number" ? item.quantity : 1;
      return sum + cost * Math.max(1, qty);
    }, 0);
    const weaponBulk = weapons.reduce((sum, weapon) => sum + (weapon.bulk ?? 0), 0);
    const weaponCost = weapons.reduce((sum, weapon) => sum + (weapon.cost ?? 0), 0);
    const armourBulk = armour?.bulk ?? 0;
    const armourCost = armour?.cost ?? 0;
    return {
      bulk: invBulk + weaponBulk + armourBulk,
      cost: invCost + weaponCost + armourCost,
    };
  }, [sheet.inventory, sheet.weapons, sheet.armour]);

  const normalizeCost = (value: number | undefined) => Math.max(0, Number(value) || 0);

  const canAffordCost = (cost: number) => (sheet.credits ?? 0) >= cost;

  const ensurePurchasable = (cost: number, label: string) => {
    if (gearAcquisitionMode !== "buy") return true;
    if (cost <= 0) return true;
    if (canAffordCost(cost)) return true;
    setGearActionError(`Not enough credits to buy ${label}.`);
    return false;
  };

  const spendCreditsForPurchase = (cost: number) =>
    gearAcquisitionMode === "buy" ? Math.max(0, (sheet.credits ?? 0) - cost) : (sheet.credits ?? 0);

  const creditAfterSale = (saleAmount: number) => Math.max(0, (sheet.credits ?? 0) + Math.max(0, saleAmount));

  const unitCost = (value: number | undefined) => normalizeCost(value);

  const adjustCredits = (direction: "add" | "remove") => {
    const delta = Math.max(0, Number(creditsAdjustAmount) || 0);
    if (!delta) return;
    const next =
      direction === "add"
        ? (sheet.credits ?? 0) + delta
        : Math.max(0, (sheet.credits ?? 0) - delta);
    updateSheet({ ...sheet, credits: next });
    setCreditsAdjustAmount(0);
  };

  const addInventoryItem = (
    item: CharacterSheet["inventory"][number],
    options?: { purchaseCost?: number }
  ): boolean => {
    const purchaseCost = normalizeCost(options?.purchaseCost);
    if (!ensurePurchasable(purchaseCost, item.name || "gear")) return false;
    const current = [...(sheet.inventory ?? [])];
    const signature = (entry: CharacterSheet["inventory"][number]) => {
      const clone: Record<string, unknown> = { ...entry };
      delete clone.id;
      delete clone.quantity;
      return JSON.stringify(clone);
    };
    const targetSignature = signature(item);
    const matchIndex = current.findIndex((entry) => signature(entry) === targetSignature);
    const nextInventory = [...current];
    if (matchIndex >= 0) {
      const existing = nextInventory[matchIndex];
      nextInventory[matchIndex] = {
        ...existing,
        quantity: (existing.quantity ?? 1) + (item.quantity ?? 1),
      } as CharacterSheet["inventory"][number];
    } else {
      nextInventory.push(item);
    }
    setGearActionError("");
    updateSheet({
      ...sheet,
      inventory: nextInventory,
      credits: spendCreditsForPurchase(purchaseCost),
    });
    return true;
  };

  const inventoryRowKey = (item: CharacterSheet["inventory"][number], idx: number) =>
    item.id ?? `inventory-${idx}`;
  /**
   * Row key that survives reordering: the weapon id plus which copy it is (catalog weapons
   * keep the catalog id, so two of the same gun share it). Unnamed entries fall back to position.
   */
  const weaponRowKey = (weapon: CharacterSheet["weapons"][number], idx: number) => {
    if (!weapon.id) return `weapon-${idx}`;
    const copy = (sheet.weapons ?? []).slice(0, idx).filter((entry) => entry.id === weapon.id).length;
    return `${weapon.id}#${copy}`;
  };

  const updateInventoryItem = (
    index: number,
    next: Partial<CharacterSheet["inventory"][number]>
  ) => {
    const nextInventory = [...(sheet.inventory ?? [])];
    const current = nextInventory[index];
    if (!current) return;
    nextInventory[index] = { ...current, ...next } as CharacterSheet["inventory"][number];
    updateSheet({ ...sheet, inventory: nextInventory });
  };

  const removeInventoryItem = (index: number, options?: { sell?: boolean }) => {
    const nextInventory = [...(sheet.inventory ?? [])];
    const removed = nextInventory[index];
    if (!removed) return;
    const key = inventoryRowKey(removed, index);
    setInventoryExpanded((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    nextInventory.splice(index, 1);
    const qty = Math.max(1, removed.quantity ?? 1);
    const sellValue = options?.sell ? unitCost(removed.cost) * qty : 0;
    updateSheet({ ...sheet, inventory: nextInventory, credits: creditAfterSale(sellValue) });
  };

  const adjustInventoryQuantity = (index: number, delta: number) => {
    const current = sheet.inventory?.[index];
    if (!current || delta === 0) return;
    const currentQty = Math.max(0, current.quantity ?? 1);
    if (delta > 0) {
      if (gearAcquisitionMode === "buy") {
        const cost = unitCost(current.cost);
        if (!ensurePurchasable(cost, current.name || "gear")) return;
        setGearActionError("");
        updateSheet({
          ...sheet,
          inventory: (sheet.inventory ?? []).map((item, i) =>
            i === index ? ({ ...item, quantity: currentQty + delta } as CharacterSheet["inventory"][number]) : item
          ),
          credits: spendCreditsForPurchase(cost * delta),
        });
        return;
      }
      updateInventoryItem(index, { quantity: currentQty + delta });
      return;
    }

    const step = Math.abs(delta);
    const nextQty = Math.max(0, currentQty - step);
    if (gearAcquisitionMode === "buy") {
      const sale = unitCost(current.cost) * Math.min(step, currentQty);
      if (nextQty <= 0) {
        removeInventoryItem(index, { sell: true });
      } else {
        updateSheet({
          ...sheet,
          inventory: (sheet.inventory ?? []).map((item, i) =>
            i === index ? ({ ...item, quantity: nextQty } as CharacterSheet["inventory"][number]) : item
          ),
          credits: creditAfterSale(sale),
        });
      }
      return;
    }

    if (nextQty <= 0) {
      removeInventoryItem(index);
      return;
    }
    updateInventoryItem(index, { quantity: nextQty });
  };

  const reorder = <T,>(items: T[], from: number, to: number): T[] => {
    if (from === to) return items;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    return next;
  };

  const reorderInventory = (from: number, to: number) => {
    const current = sheet.inventory ?? [];
    if (from < 0 || to < 0 || from >= current.length || to >= current.length) return;
    updateSheet({ ...sheet, inventory: reorder(current, from, to) });
  };

  const formatPreviewValue = (value: unknown): string => {
    if (value === null || value === undefined || value === "") return "-";
    if (Array.isArray(value)) return value.length ? value.map((v) => String(v)).join(", ") : "-";
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    }
    return String(value);
  };

  const previewLabel = (key: string) =>
    key
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
      .replace(/\b\w/g, (char) => char.toUpperCase());

  const buildPreviewRows = (
    details: Record<string, unknown>,
    options?: { skillLabelById?: Record<string, string> }
  ) => {
    const rows = Object.entries(details)
      .filter(([key]) => key !== "id")
      .map(([key, value]) => {
        if (key === "skillId") {
          const skillKey = String(value ?? "");
          const pretty = options?.skillLabelById?.[skillKey] ?? skillKey;
          return {
            label: "Skill Used",
            value: formatPreviewValue(pretty),
          };
        }
        return {
          label: previewLabel(key),
          value: formatPreviewValue(value),
        };
      });
    rows.sort((a, b) => {
      if (a.label === "Name") return -1;
      if (b.label === "Name") return 1;
      return a.label.localeCompare(b.label);
    });
    return rows;
  };

  /** Catalog rows for the equipment step's shop lists: key stats in one line, full details on open. */
  const catalogEntries = useMemo(() => {
    const join = (parts: Array<string | false | undefined>) => parts.filter(Boolean).join(" · ");
    const entry = (key: string, name: string, cost: number | undefined, summary: string, details: Record<string, unknown>) => ({
      key,
      name,
      cost: unitCost(cost),
      summary,
      details: buildPreviewRows(details, { skillLabelById }).filter((row) => row.label !== "Name"),
    });
    const empty = { weapons: [], armour: [], gear: { item: [], cyberware: [], narcotics: [], hacker_gear: [] } };
    if (!gearData) return empty as unknown as { weapons: CatalogEntry[]; armour: CatalogEntry[]; gear: Record<GearType, CatalogEntry[]> };
    return {
      weapons: gearData.weapons.weapons.map((w) =>
        entry(w.id ?? w.name, w.name, w.cost, join([
          skillLabelById[w.skillId ?? ""] ?? w.skillId,
          w.useDC !== undefined && `DC ${w.useDC}`,
          w.damage !== undefined && `Dmg ${w.damage}`,
          w.range,
        ]), w)
      ),
      armour: gearData.armour.armor.map((a) =>
        entry(a.id ?? a.name, a.name, a.cost, join([
          a.protection !== undefined && `Protection ${a.protection}`,
          a.durability !== undefined && `Durability ${a.durability}`,
          a.bulk !== undefined && `Bulk ${a.bulk}`,
        ]), a)
      ),
      gear: {
        item: gearData.items.items.map((i) => entry(i.name, i.name, i.cost, i.effect ?? "", i)),
        cyberware: gearData.cyberware.cyberware.map((c) =>
          entry(c.name, c.name, c.cost, join([c.tier !== undefined && `Tier ${c.tier}`, c.effect]), c)
        ),
        narcotics: gearData.narcotics.narcotics.map((n) => entry(n.name, n.name, n.cost, n.effect ?? "", n)),
        hacker_gear: [
          ...gearData.hacking.rigs.map((r) =>
            entry(`rig:${r.name}`, `Rig: ${r.name}`, r.cost, join([
              r.systemTierAccess !== undefined && `System tier ${r.systemTierAccess}`,
              r.maxSoftwareTier !== undefined && `Max software tier ${r.maxSoftwareTier}`,
            ]), r)
          ),
          ...gearData.hacking.software.map((sw) =>
            entry(`software:${sw.name}`, `Software: ${sw.name}`, sw.cost, join([sw.tier !== undefined && `Tier ${sw.tier}`, sw.notes]), sw)
          ),
        ],
      } as Record<GearType, CatalogEntry[]>,
    };
    // buildPreviewRows and unitCost are pure helpers.
  }, [gearData, skillLabelById]);

  const addCatalogGear = (gearType: GearType, gearKey: string) => {
    if (!gearData || !gearKey) return;
    if (gearType === "item") {
      const entry = gearData.items.items.find((item) => item.name === gearKey);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "item",
        name: entry.name,
        quantity: 1,
        uses: entry.uses,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearType === "cyberware") {
      const entry = gearData.cyberware.cyberware.find((item) => item.name === gearKey);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "cyberware",
        name: entry.name,
        quantity: 1,
        tier: entry.tier,
        installationDifficulty: entry.installationDifficulty,
        requirements: entry.requirements,
        physicalImpact: entry.physicalImpact,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearType === "narcotics") {
      const entry = gearData.narcotics.narcotics.find((item) => item.name === gearKey);
      if (!entry) return;
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "narcotics",
        name: entry.name,
        quantity: 1,
        uses: entry.uses,
        addictionScore: entry.addictionScore,
        legality: entry.legality,
        bulk: entry.bulk,
        effect: entry.effect,
        cost: entry.cost,
      }, { purchaseCost: entry.cost });
      return;
    }
    if (gearType === "hacker_gear") {
      if (gearKey.startsWith("rig:")) {
        const name = gearKey.replace("rig:", "");
        const entry = gearData.hacking.rigs.find((item) => item.name === name);
        if (!entry) return;
        addInventoryItem({
          id: crypto.randomUUID(),
          type: "hacker_gear",
          name: entry.name,
          quantity: 1,
          systemTierAccess: entry.systemTierAccess,
          maxSoftwareTier: entry.maxSoftwareTier,
          bulk: entry.bulk,
          cost: entry.cost,
        }, { purchaseCost: entry.cost });
      return;
    }
      if (gearKey.startsWith("software:")) {
        const name = gearKey.replace("software:", "");
        const entry = gearData.hacking.software.find((item) => item.name === name);
        if (!entry) return;
        addInventoryItem({
          id: crypto.randomUUID(),
          type: "hacker_gear",
          name: entry.name,
          quantity: 1,
          tier: entry.tier,
          notes: entry.notes,
          cost: entry.cost,
        }, { purchaseCost: entry.cost });
      }
    }
  };

  const addCustomGear = () => {
    setGearActionError("");
    if (customGearType === "item") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "item",
        name: "",
        quantity: 1,
        uses: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    if (customGearType === "cyberware") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "cyberware",
        name: "",
        quantity: 1,
        tier: 0,
        installationDifficulty: 0,
        requirements: "",
        physicalImpact: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    if (customGearType === "narcotics") {
      addInventoryItem({
        id: crypto.randomUUID(),
        type: "narcotics",
        name: "",
        quantity: 1,
        uses: 0,
        addictionScore: 0,
        legality: "",
        bulk: 0,
        effect: "",
        cost: 0,
      });
      return;
    }
    addInventoryItem({
      id: crypto.randomUUID(),
      type: "hacker_gear",
      name: "",
      quantity: 1,
      systemTierAccess: 0,
      maxSoftwareTier: 0,
      tier: 0,
      bulk: 0,
      cost: 0,
      notes: "",
    });
  };

  const addCatalogWeapon = (weaponKey: string) => {
    if (!gearData || !weaponKey) return;
    const entry =
      gearData.weapons.weapons.find((weapon) => weapon.id === weaponKey) ??
      gearData.weapons.weapons.find((weapon) => weapon.name === weaponKey);
    if (!entry) return;
    const purchaseCost = normalizeCost(entry.cost);
    if (!ensurePurchasable(purchaseCost, entry.name)) return;
    setGearActionError("");
    updateSheet({
      ...sheet,
      weapons: [
        ...(sheet.weapons ?? []),
        {
          id: entry.id ?? crypto.randomUUID(),
          name: entry.name,
          skillId: entry.skillId,
          useDC: entry.useDC,
          damage: entry.damage,
          range: entry.range,
          ammo: entry.ammo,
          bulk: entry.bulk,
          cost: entry.cost,
          req: entry.req,
          damageType: entry.damageType,
          keywords: entry.keywords,
        },
      ],
      credits: spendCreditsForPurchase(purchaseCost),
    });
  };

  const getWeaponAmmoCap = (weapon: CharacterSheet["weapons"][number]): number | undefined => {
    if (!gearData) return undefined;
    const fromCatalog =
      gearData.weapons.weapons.find((entry) => entry.id === weapon.id) ??
      gearData.weapons.weapons.find((entry) => entry.name === weapon.name);
    return typeof fromCatalog?.ammo === "number" ? fromCatalog.ammo : undefined;
  };

  const isMeleeWeapon = (weapon: CharacterSheet["weapons"][number]) =>
    String(weapon.skillId ?? "").toLowerCase().includes("melee");

  const isWeaponAmmoEditable = (weapon: CharacterSheet["weapons"][number]) => {
    const cap = getWeaponAmmoCap(weapon);
    if (typeof cap === "number" && cap > 0) return true;
    if (isMeleeWeapon(weapon)) return false;
    return true;
  };

  const updateWeapon = (index: number, next: Partial<CharacterSheet["weapons"][number]>) => {
    const nextWeapons = [...(sheet.weapons ?? [])];
    const current = nextWeapons[index];
    if (!current) return;
    const candidate = { ...current, ...next };
    const cap = getWeaponAmmoCap(candidate);
    if (!isWeaponAmmoEditable(candidate)) {
      candidate.ammo = undefined;
    } else if (typeof candidate.ammo === "number") {
      const max = typeof cap === "number" ? cap : Number.MAX_SAFE_INTEGER;
      candidate.ammo = Math.max(0, Math.min(max, candidate.ammo));
    }
    nextWeapons[index] = candidate;
    updateSheet({ ...sheet, weapons: nextWeapons });
  };

  const removeWeapon = (index: number, options?: { sell?: boolean }) => {
    const nextWeapons = [...(sheet.weapons ?? [])];
    const removed = nextWeapons[index];
    if (removed) {
      const key = weaponRowKey(removed, index);
      setWeaponExpanded((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    nextWeapons.splice(index, 1);
    const sellValue = options?.sell && removed ? unitCost(removed.cost) : 0;
    updateSheet({ ...sheet, weapons: nextWeapons, credits: creditAfterSale(sellValue) });
  };

  const setInventoryGameplayEffects = (index: number, effects: string[]) => {
    const current = sheet.inventory?.[index];
    if (!current) return;
    updateInventoryItem(index, { gameplayEffects: effects });
  };

  const setWeaponGameplayEffects = (index: number, effects: string[]) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    updateWeapon(index, { gameplayEffects: effects });
  };

  const setEquippedArmourById = (id: string | undefined) => {
    updateSheet({ ...sheet, ...withArmours(armourCollection, id) });
  };

  const updateArmourById = (id: string | undefined, next: Partial<NonNullable<CharacterSheet["armour"]>>) => {
    if (!id) return;
    const armours = armourCollection.map((entry) => (entry.id === id ? { ...entry, ...next } : entry));
    updateSheet({ ...sheet, ...withArmours(armours, activeArmour?.id) });
  };

  const removeArmourById = (id: string | undefined, options?: { sell?: boolean }) => {
    if (!id) return;
    const removed = armourCollection.find((entry) => entry.id === id);
    const armours = armourCollection.filter((entry) => entry.id !== id);
    const sellValue = options?.sell && removed ? unitCost(removed.cost) : 0;
    updateSheet({
      ...sheet,
      ...withArmours(armours, activeArmour?.id),
      credits: creditAfterSale(sellValue),
    });
  };

  const setArmourGameplayEffectsById = (id: string | undefined, effects: string[]) => {
    updateArmourById(id, { gameplayEffects: effects });
  };

  const reorderWeapons = (from: number, to: number) => {
    const current = sheet.weapons ?? [];
    if (from < 0 || to < 0 || from >= current.length || to >= current.length) return;
    updateSheet({ ...sheet, weapons: reorder(current, from, to) });
  };


  const nudgeWeaponAmmo = (index: number, delta: number) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    if (!isWeaponAmmoEditable(current)) return;
    const cap = getWeaponAmmoCap(current);
    const max = typeof cap === "number" ? cap : Number.MAX_SAFE_INTEGER;
    updateWeapon(index, { ammo: Math.max(0, Math.min(max, (current.ammo ?? 0) + delta)) });
  };

  const isWeaponEquipped = (weapon: CharacterSheet["weapons"][number]) =>
    Boolean(weapon.keywordParams?.equipped);

  const isWeaponTwoHanded = (weapon: CharacterSheet["weapons"][number]) =>
    (weapon.keywords ?? []).some((keyword) => {
      const normalized = String(keyword).toLowerCase().replace(/[^a-z0-9]/g, "");
      return normalized === "twohanded";
    });

  const missingWeaponRequirements = (weapon: CharacterSheet["weapons"][number]) => {
    const req = String(weapon.req ?? "").trim();
    if (!req) return [] as string[];
    const matches = [...req.matchAll(/\b(PHYS|REF|SOC|MENT)\s*(\d+)\b/gi)];
    return matches
      .map((match) => {
        const key = String(match[1] ?? "").toLowerCase() as AttributeKey;
        const required = Number(match[2] ?? 0) || 0;
        const current = Number(sheet.attributes?.[key] ?? 0);
        if (current >= required) return "";
        return `${key.toUpperCase()} ${required}`;
      })
      .filter(Boolean);
  };

  const setWeaponEquipped = (index: number, equipped: boolean) => {
    const current = sheet.weapons?.[index];
    if (!current) return;
    const currentParams = { ...(current.keywordParams ?? {}) };
    if (equipped) currentParams.equipped = true;
    else delete currentParams.equipped;
    updateWeapon(index, { keywordParams: Object.keys(currentParams).length ? currentParams : undefined });
  };

  const toggleWeaponEquip = (index: number) => {
    const weapon = sheet.weapons?.[index];
    if (!weapon) return;
    if (isWeaponEquipped(weapon)) {
      setGearActionError("");
      setWeaponEquipped(index, false);
      return;
    }

    const missingReq = missingWeaponRequirements(weapon);
    if (missingReq.length) {
      setGearActionError(`You do not meet the requirements for this weapon: ${missingReq.join(", ")}.`);
      return;
    }

    const weapons = sheet.weapons ?? [];
    const equippedIndexes = weapons
      .map((entry, idx) => (isWeaponEquipped(entry) ? idx : -1))
      .filter((idx) => idx >= 0);
    const equippedTwoHanded = equippedIndexes.find((idx) => isWeaponTwoHanded(weapons[idx]));
    const targetTwoHanded = isWeaponTwoHanded(weapon);

    if (targetTwoHanded && equippedIndexes.length > 0) {
      setGearActionError("This weapon is two-handed and cannot be equipped with another weapon.");
      return;
    }
    if (!targetTwoHanded && equippedTwoHanded !== undefined) {
      setGearActionError("A two-handed weapon is already equipped. Unequip it before equipping another weapon.");
      return;
    }
    if (equippedIndexes.length >= 2) {
      setGearActionError("You may only have 2 weapons equipped at one time.");
      return;
    }

    setGearActionError("");
    setWeaponEquipped(index, true);
  };

  const reloadWeaponAmmo = (index: number) => {
    const weapon = sheet.weapons?.[index];
    if (!weapon || !gearData) return;
    if (!isWeaponAmmoEditable(weapon)) return;
    const fromCatalog =
      gearData.weapons.weapons.find((entry) => entry.id === weapon.id) ??
      gearData.weapons.weapons.find((entry) => entry.name === weapon.name);
    const cap = fromCatalog?.ammo;
    if (typeof cap === "number") {
      updateWeapon(index, { ammo: Math.max(0, cap) });
      return;
    }
    updateWeapon(index, { ammo: Math.max(0, weapon.ammo ?? 0) });
  };

  const addCatalogArmour = (armourKey: string) => {
    if (!gearData || !armourKey) return;
    const entry =
      gearData.armour.armor.find((armor) => armor.id === armourKey) ??
      gearData.armour.armor.find((armor) => armor.name === armourKey);
    if (!entry) return;
    const purchaseCost = normalizeCost(entry.cost);
    if (!ensurePurchasable(purchaseCost, entry.name)) return;
    const candidate = {
      id: crypto.randomUUID(),
      name: entry.name,
      protection: entry.protection,
      durability: entry.durability
        ? { current: entry.durability, max: entry.durability }
        : undefined,
      bulk: entry.bulk,
      req: entry.req,
      cost: entry.cost,
      special: entry.special,
      keywords: entry.keywords,
    };
    setGearActionError("");
    updateSheet({
      ...sheet,
      ...withArmours([...armourCollection, candidate], activeArmour?.id),
      credits: spendCreditsForPurchase(purchaseCost),
    });
  };

  const inventoryRows = useMemo(() => (sheet.inventory ?? []).map((gear, index) => ({ gear, index })), [sheet.inventory]);
  const weaponRows = useMemo(() => (sheet.weapons ?? []).map((weapon, index) => ({ weapon, index })), [sheet.weapons]);
  const armourRows = useMemo(
    () => armourCollection.map((armor, index) => ({ armor, index, key: armor.id ?? `armour-${index}` })),
    [armourCollection]
  );

  return { addCatalogArmour, addCatalogGear, addCatalogWeapon, addCustomGear, adjustCredits, adjustInventoryQuantity, armourExpanded, armourRows, canAffordCost, catalogEntries, creditsAdjustAmount, customGearType, gearAcquisitionMode, gearActionError, gearPickType, gearTotals, getWeaponAmmoCap, inventoryExpanded, inventoryRowKey, inventoryRows, isWeaponAmmoEditable, isWeaponEquipped, nudgeWeaponAmmo, reloadWeaponAmmo, removeArmourById, removeInventoryItem, removeWeapon, reorder, reorderInventory, reorderWeapons, setArmourExpanded, setArmourGameplayEffectsById, setCreditsAdjustAmount, setCustomGearType, setEquippedArmourById, setGearAcquisitionMode, setGearActionError, setGearPickType, setInventoryExpanded, setInventoryGameplayEffects, setWeaponExpanded, setWeaponGameplayEffects, toggleWeaponEquip, unitCost, updateArmourById, updateInventoryItem, updateWeapon, weaponExpanded, weaponRowKey, weaponRows };
}
