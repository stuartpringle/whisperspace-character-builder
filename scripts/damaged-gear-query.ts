// Prints a read-only MySQL 8 query that counts cloud characters whose gear matches the old
// reload bug's fingerprint (see src/model/gearRepair.ts, which repairs it in the app).
//   npx tsx scripts/damaged-gear-query.ts [rules-api base URL] > damaged-gear.sql
// The query only SELECTs. It returns counts, not character data.
import { RESET_ARMOUR, RESET_WEAPON } from "../src/model/gearRepair.ts";

const base = process.argv[2] ?? "https://rules-api.whisperspace.com/rules-api/latest";
const get = async (file: string) => {
  const res = await fetch(`${base}/${file}`);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return res.json();
};

const [weapons, armour, items, cyberware, narcotics, hacking] = await Promise.all(
  ["weapons.json", "armour.json", "items.json", "cyberware.json", "narcotics.json", "hacking_gear.json"].map(get)
);

type Named = { name: string };
const sqlList = (names: string[]) =>
  [...new Set(names.map((n) => n.trim().toLowerCase()))].map((n) => `'${n.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`).join(", ");

// Same rules as gearRepair.ts: only gear named like a catalog entry that has real stats.
const weaponNames = sqlList((weapons.weapons as Array<Named & { skillId?: string }>).filter((w) => w.skillId).map((w) => w.name));
const armourNames = sqlList((armour.armor as Array<Named & { durability?: number }>).filter((a) => a.durability).map((a) => a.name));
const itemNames = new Set((items.items as Named[]).map((i) => i.name.trim().toLowerCase()));
const specialNames = sqlList(
  [...cyberware.cyberware, ...narcotics.narcotics, ...hacking.rigs, ...hacking.software]
    .map((e: Named) => e.name)
    .filter((n: string) => !itemNames.has(n.trim().toLowerCase()))
);

const armourRows = (path: string) => `
  SELECT c.id, 'armour' AS kind
  FROM characters c,
       JSON_TABLE(IF(JSON_VALID(c.data), c.data, '{}'), '${path}' COLUMNS (
         name VARCHAR(255) PATH '$.name',
         protection DOUBLE PATH '$.protection',
         dmax DOUBLE PATH '$.durability.max'
       )) t
  WHERE LOWER(TRIM(t.name)) IN (${armourNames})
    AND COALESCE(t.protection, ${RESET_ARMOUR.protection}) = ${RESET_ARMOUR.protection}
    AND COALESCE(t.dmax, ${RESET_ARMOUR.durabilityMax}) = ${RESET_ARMOUR.durabilityMax}`;

console.log(`-- Read-only: counts characters with gear reset by the old reload bug.
-- Generated ${new Date().toISOString()} from ${base}
WITH damaged AS (
  SELECT c.id, 'weapon' AS kind
  FROM characters c,
       JSON_TABLE(IF(JSON_VALID(c.data), c.data, '{}'), '$.weapons[*]' COLUMNS (
         name VARCHAR(255) PATH '$.name',
         skill VARCHAR(255) PATH '$.skillId',
         damage DOUBLE PATH '$.damage',
         dc DOUBLE PATH '$.useDC'
       )) t
  WHERE LOWER(TRIM(t.name)) IN (${weaponNames})
    AND COALESCE(TRIM(t.skill), '${RESET_WEAPON.skillId}') = '${RESET_WEAPON.skillId}'
    AND COALESCE(t.damage, ${RESET_WEAPON.damage}) = ${RESET_WEAPON.damage}
    AND COALESCE(t.dc, ${RESET_WEAPON.useDC}) = ${RESET_WEAPON.useDC}
  UNION ALL${armourRows("$.armours[*]")}
  UNION ALL${armourRows("$.armour")}
  UNION ALL
  SELECT c.id, 'inventory' AS kind
  FROM characters c,
       JSON_TABLE(IF(JSON_VALID(c.data), c.data, '{}'), '$.inventory[*]' COLUMNS (
         name VARCHAR(255) PATH '$.name',
         type VARCHAR(32) PATH '$.type'
       )) t
  WHERE COALESCE(t.type, 'item') = 'item'
    AND LOWER(TRIM(t.name)) IN (${specialNames})
)
SELECT
  (SELECT COUNT(*) FROM characters) AS total_characters,
  (SELECT COUNT(*) FROM characters WHERE NOT JSON_VALID(data)) AS invalid_json,
  COUNT(DISTINCT id) AS affected_characters,
  SUM(kind = 'weapon') AS damaged_weapons,
  SUM(kind = 'armour') AS damaged_armour,
  SUM(kind = 'inventory') AS mistyped_inventory
FROM damaged;`);
