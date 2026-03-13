export const PDF_TEMPLATE_WIDTH = 2400;
export const PDF_TEMPLATE_HEIGHT = 3150;

export const PDF_TEMPLATE = {
  header: {
    name: { x: 44, y: 118, width: 760, fontSize: 48 },
    background: { x: 1016, y: 118, width: 700, fontSize: 38 },
    motivation: { x: 1814, y: 118, width: 540, fontSize: 38 },
  },
  topStats: {
    wounds: [
      { x: 118, y: 354 },
      { x: 204, y: 354 },
      { x: 118, y: 458 },
      { x: 204, y: 458 },
      { x: 370, y: 406 },
      { x: 539, y: 380 },
      { x: 706, y: 431 },
    ],
    stress: [
      { x: 1010, y: 405 },
      { x: 1098, y: 405 },
      { x: 1188, y: 405 },
      { x: 1278, y: 405 },
      { x: 1456, y: 405 },
      { x: 1546, y: 405 },
      { x: 1636, y: 405 },
    ],
    indomitable: { x: 1242, y: 576 },
    cuf: { x: 1908, y: 430, width: 312, fontSize: 46 },
    speed: { x: 2248, y: 430, width: 120, fontSize: 46 },
  },
  attributes: {
    phys: { x: 250, y: 922, fontSize: 66 },
    ref: { x: 250, y: 1262, fontSize: 66 },
    soc: { x: 250, y: 1594, fontSize: 66 },
    ment: { x: 250, y: 1928, fontSize: 66 },
  },
  inherentGroups: {
    phys: { startX: 816, startY: 786, rowHeight: 43, pipGap: 58 },
    ref: { startX: 816, startY: 1122, rowHeight: 43, pipGap: 58 },
    soc: { startX: 816, startY: 1458, rowHeight: 43, pipGap: 58 },
    ment: { startX: 816, startY: 1791, rowHeight: 43, pipGap: 58 },
  },
  focusGroups: {
    combat: { startX: 418, startY: 2496, rowHeight: 43, pipGap: 58 },
    education: { startX: 1250, startY: 2496, rowHeight: 43, pipGap: 58 },
    vehicles: { startX: 2172, startY: 2496, rowHeight: 43, pipGap: 58 },
  },
  tables: {
    weapon: {
      columns: [
        { x: 1294, width: 316 },
        { x: 1618, width: 146 },
        { x: 1772, width: 92 },
        { x: 1873, width: 146 },
        { x: 2028, width: 154 },
        { x: 2190, width: 110 },
        { x: 2308, width: 98 },
      ],
      y: 868,
      fontSize: 31,
    },
    armour: {
      columns: [
        { x: 1294, width: 314 },
        { x: 1617, width: 202 },
        { x: 1826, width: 208 },
        { x: 2045, width: 117 },
        { x: 2171, width: 234 },
      ],
      y: 1055,
      fontSize: 31,
    },
    feats: {
      x: 1300,
      y: 1318,
      width: 1094,
      lineHeight: 52,
      maxLines: 2,
      fontSize: 30,
    },
    inventory: {
      x: 1300,
      y: 1642,
      width: 840,
      lineHeight: 66,
      maxLines: 3,
      fontSize: 32,
    },
    cash: {
      x: 2190,
      y: 1642,
      width: 194,
      fontSize: 34,
    },
  },
} as const;
