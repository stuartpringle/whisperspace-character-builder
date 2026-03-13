export const PDF_TEMPLATE_WIDTH = 2400;
export const PDF_TEMPLATE_HEIGHT = 3150;

export const PDF_TEMPLATE = {
  header: {
    name: { x: 46, y: 136, width: 760, fontSize: 56 },
    background: { x: 1018, y: 136, width: 700, fontSize: 42 },
    motivation: { x: 1816, y: 136, width: 540, fontSize: 42 },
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
    cuf: { x: 1938, y: 484, width: 252, fontSize: 58 },
    speed: { x: 2258, y: 484, width: 110, fontSize: 54 },
  },
  attributes: {
    phys: { x: 236, y: 962, width: 118, fontSize: 78 },
    ref: { x: 236, y: 1298, width: 118, fontSize: 78 },
    soc: { x: 236, y: 1634, width: 118, fontSize: 78 },
    ment: { x: 236, y: 1968, width: 118, fontSize: 78 },
  },
  inherentGroups: {
    phys: { startX: 820, startY: 792, rowHeight: 43.5, pipGap: 58 },
    ref: { startX: 820, startY: 1128, rowHeight: 43.5, pipGap: 58 },
    soc: { startX: 820, startY: 1464, rowHeight: 43.5, pipGap: 58 },
    ment: { startX: 820, startY: 1798, rowHeight: 43.5, pipGap: 58 },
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
      y: 874,
      rowHeight: 80,
      fontSize: 29,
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
      y: 1332,
      width: 1094,
      lineHeight: 52,
      maxLines: 2,
      fontSize: 31,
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
      x: 2194,
      y: 1656,
      width: 194,
      fontSize: 38,
    },
  },
} as const;
