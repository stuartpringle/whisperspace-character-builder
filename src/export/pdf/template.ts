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
    phys: { x: 135, y: 806, width: 76, fontSize: 90 },
    ref: { x: 135, y: 1212, width: 76, fontSize: 90 },
    soc: { x: 135, y: 1548, width: 76, fontSize: 90 },
    ment: { x: 135, y: 1980, width: 76, fontSize: 90 },
  },
  inherentGroups: {
    phys: { startX: 860, startY: 800, rowHeight: 43.5, pipGap: 58 },
    ref: { startX: 860, startY: 1136, rowHeight: 43.5, pipGap: 58 },
    soc: { startX: 860, startY: 1472, rowHeight: 43.5, pipGap: 58 },
    ment: { startX: 860, startY: 1806, rowHeight: 43.5, pipGap: 58 },
  },
  focusGroups: {
    combat: { startX: 481, startY: 2502, rowHeight: 43.5, pipGap: 58 },
    education: { startX: 1283, startY: 2480, rowHeight: 43.5, pipGap: 58 },
    vehicles: { startX: 2235, startY: 2502, rowHeight: 43.5, pipGap: 58 },
  },
  learningFocusPips: {
    combat: { x: 86, y: 2443 },
    education: { x: 910, y: 2388 },
    vehicles: { x: 1834, y: 2443 },
  },
  tables: {
    weapon: {
      columns: [
        { x: 1258, width: 168 },
        { x: 1436, width: 154 },
        { x: 1598, width: 104 },
        { x: 1710, width: 146 },
        { x: 1862, width: 136 },
        { x: 2006, width: 124 },
        { x: 2138, width: 84 },
        { x: 2230, width: 132 },
      ],
      y: 807,
      rowHeight: 42,
      fontSize: 18,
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
