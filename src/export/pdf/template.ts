export const PDF_TEMPLATE_WIDTH = 2400;
export const PDF_TEMPLATE_HEIGHT = 3150;

export const PDF_TEMPLATE = {
  header: {
    name: { x: 48, y: 156, width: 760, fontSize: 62 },
    background: { x: 1020, y: 154, width: 700, fontSize: 46 },
    motivation: { x: 1818, y: 154, width: 540, fontSize: 46 },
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
    cuf: { x: 1948, y: 494, width: 244, fontSize: 62 },
    speed: { x: 2264, y: 494, width: 102, fontSize: 58 },
  },
  attributes: {
    phys: { x: 262, y: 978, width: 110, fontSize: 86 },
    ref: { x: 262, y: 1312, width: 110, fontSize: 86 },
    soc: { x: 262, y: 1648, width: 110, fontSize: 86 },
    ment: { x: 262, y: 1982, width: 110, fontSize: 86 },
  },
  inherentGroups: {
    phys: { startX: 824, startY: 798, rowHeight: 43.5, pipGap: 58 },
    ref: { startX: 824, startY: 1134, rowHeight: 43.5, pipGap: 58 },
    soc: { startX: 824, startY: 1470, rowHeight: 43.5, pipGap: 58 },
    ment: { startX: 824, startY: 1804, rowHeight: 43.5, pipGap: 58 },
  },
  focusGroups: {
    combat: { startX: 422, startY: 2502, rowHeight: 43.5, pipGap: 58 },
    education: { startX: 1254, startY: 2502, rowHeight: 43.5, pipGap: 58 },
    vehicles: { startX: 2176, startY: 2502, rowHeight: 43.5, pipGap: 58 },
  },
  learningFocusPips: {
    combat: { x: 96, y: 2452 },
    education: { x: 920, y: 2452 },
    vehicles: { x: 1844, y: 2452 },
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
      y: 880,
      rowHeight: 50,
      fontSize: 24,
    },
    armour: {
      columns: [
        { x: 1294, width: 314 },
        { x: 1617, width: 202 },
        { x: 1826, width: 208 },
        { x: 2045, width: 117 },
        { x: 2171, width: 234 },
      ],
      y: 1068,
      lineHeight: 36,
      fontSize: 29,
    },
    feats: {
      x: 1300,
      y: 1344,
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
      x: 2198,
      y: 1668,
      width: 194,
      fontSize: 38,
    },
  },
} as const;
