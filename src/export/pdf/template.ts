export const PDF_TEMPLATE_WIDTH = 2400;
export const PDF_TEMPLATE_HEIGHT = 3150;

export const PDF_TEMPLATE = {
  header: {
    name: { x: 56, y: 188, width: 760, fontSize: 70 },
    background: { x: 1024, y: 184, width: 700, fontSize: 50 },
    motivation: { x: 1822, y: 184, width: 540, fontSize: 50 },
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
    cuf: { x: 1675, y: 462, width: 242, fontSize: 64 },
    speed: { x: 2181, y: 462, width: 100, fontSize: 60 },
  },
  attributes: {
    phys: { x: 135, y: 878, width: 76, fontSize: 90 },
    ref: { x: 135, y: 1212, width: 76, fontSize: 90 },
    soc: { x: 135, y: 1548, width: 76, fontSize: 90 },
    ment: { x: 135, y: 1882, width: 76, fontSize: 90 },
  },
  inherentGroups: {
    phys: { startX: 800, startY: 806, rowHeight: 43.5, pipGap: 58 },
    ref: { startX: 800, startY: 1142, rowHeight: 43.5, pipGap: 58 },
    soc: { startX: 800, startY: 1478, rowHeight: 43.5, pipGap: 58 },
    ment: { startX: 800, startY: 1812, rowHeight: 43.5, pipGap: 58 },
  },
  focusGroups: {
    combat: { startX: 422, startY: 2502, rowHeight: 43.5, pipGap: 58 },
    education: { startX: 1224, startY: 2480, rowHeight: 43.5, pipGap: 58 },
    vehicles: { startX: 2176, startY: 2502, rowHeight: 43.5, pipGap: 58 },
  },
  learningFocusPips: {
    combat: { x: 96, y: 2452 },
    education: { x: 920, y: 2397 },
    vehicles: { x: 1844, y: 2452 },
  },
  tables: {
    weapon: {
      columns: [
        { x: 1264, width: 316 },
        { x: 1588, width: 146 },
        { x: 1742, width: 92 },
        { x: 1843, width: 146 },
        { x: 1998, width: 154 },
        { x: 2160, width: 110 },
        { x: 2278, width: 98 },
      ],
      y: 807,
      rowHeight: 42,
      fontSize: 20,
    },
    armour: {
      columns: [
        { x: 1264, width: 314 },
        { x: 1587, width: 202 },
        { x: 1796, width: 208 },
        { x: 2015, width: 117 },
        { x: 2141, width: 234 },
      ],
      y: 1068,
      lineHeight: 36,
      fontSize: 29,
    },
    feats: {
      x: 1270,
      y: 1279,
      width: 1094,
      lineHeight: 52,
      maxLines: 2,
      fontSize: 30,
    },
    inventory: {
      x: 1270,
      y: 1642,
      width: 840,
      lineHeight: 66,
      maxLines: 3,
      fontSize: 32,
    },
    cash: {
      x: 1998,
      y: 1538,
      width: 194,
      fontSize: 38,
    },
  },
} as const;
