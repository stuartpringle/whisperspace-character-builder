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
    phys: { startX: 808, startY: 811, rowHeight: 43.5, pipGap: 58 },
    ref: { startX: 808, startY: 1147, rowHeight: 43.5, pipGap: 58 },
    soc: { startX: 808, startY: 1483, rowHeight: 43.5, pipGap: 58 },
    ment: { startX: 808, startY: 1817, rowHeight: 43.5, pipGap: 58 },
  },
  focusGroups: {
    combat: { startX: 430, startY: 2507, rowHeight: 43.5, pipGap: 58 },
    education: { startX: 1232, startY: 2485, rowHeight: 43.5, pipGap: 58 },
    vehicles: { startX: 2184, startY: 2507, rowHeight: 43.5, pipGap: 58 },
  },
  learningFocusPips: {
    combat: { x: 102, y: 2457 },
    education: { x: 926, y: 2402 },
    vehicles: { x: 1850, y: 2457 },
  },
  tables: {
    weapon: {
      columns: [
        { x: 1264, width: 296 },
        { x: 1568, width: 144 },
        { x: 1720, width: 88 },
        { x: 1816, width: 118 },
        { x: 1942, width: 120 },
        { x: 2070, width: 306 },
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
