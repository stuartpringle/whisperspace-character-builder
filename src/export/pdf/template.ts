export const PDF_TEMPLATE_WIDTH = 2400;
export const PDF_TEMPLATE_HEIGHT = 3150;

export const PDF_TEMPLATE = {
  header: {
    name: { x: 36, y: 78, width: 760, fontSize: 42 },
    background: { x: 1010, y: 78, width: 700, fontSize: 34 },
    motivation: { x: 1810, y: 78, width: 540, fontSize: 34 },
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
    cuf: { x: 1908, y: 430, width: 312, fontSize: 40 },
    speed: { x: 2248, y: 430, width: 120, fontSize: 40 },
  },
  attributes: {
    phys: { x: 172, y: 884, fontSize: 54 },
    ref: { x: 172, y: 1210, fontSize: 54 },
    soc: { x: 172, y: 1545, fontSize: 54 },
    ment: { x: 172, y: 1880, fontSize: 54 },
  },
  inherentGroups: {
    phys: { startX: 823, startY: 778, rowHeight: 92, pipGap: 72 },
    ref: { startX: 823, startY: 1105, rowHeight: 92, pipGap: 72 },
    soc: { startX: 823, startY: 1438, rowHeight: 92, pipGap: 72 },
    ment: { startX: 823, startY: 1770, rowHeight: 92, pipGap: 72 },
  },
  focusGroups: {
    combat: { startX: 420, startY: 2488, rowHeight: 78, pipGap: 68 },
    education: { startX: 1252, startY: 2488, rowHeight: 78, pipGap: 68 },
    vehicles: { startX: 2174, startY: 2488, rowHeight: 78, pipGap: 68 },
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
      y: 776,
      fontSize: 26,
    },
    armour: {
      columns: [
        { x: 1294, width: 314 },
        { x: 1617, width: 202 },
        { x: 1826, width: 208 },
        { x: 2045, width: 117 },
        { x: 2171, width: 234 },
      ],
      y: 963,
      fontSize: 26,
    },
    feats: {
      x: 1300,
      y: 1242,
      width: 1094,
      lineHeight: 46,
      maxLines: 2,
      fontSize: 26,
    },
    inventory: {
      x: 1300,
      y: 1554,
      width: 840,
      lineHeight: 60,
      maxLines: 3,
      fontSize: 28,
    },
    cash: {
      x: 2190,
      y: 1554,
      width: 194,
      fontSize: 30,
    },
  },
} as const;
