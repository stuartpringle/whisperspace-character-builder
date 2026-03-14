export const PDF_TEMPLATE_WIDTH = 2400;
export const PDF_TEMPLATE_HEIGHT = 3150;

type PipGrid = {
  startX: number;
  startY: number;
  rowHeight: number;
  pipGap: number;
  rowOffsets?: readonly number[];
  colOffsets?: readonly number[];
};

export function getGridX(group: PipGrid, pipIndex: number) {
  return group.startX + (group.colOffsets?.[pipIndex] ?? pipIndex * group.pipGap);
}

export function getGridY(group: PipGrid, rowIndex: number) {
  return group.startY + (group.rowOffsets?.[rowIndex] ?? rowIndex * group.rowHeight);
}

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
    phys: { x: 135, y: 826, width: 76, fontSize: 90 },
    ref: { x: 135, y: 1192, width: 76, fontSize: 90 },
    soc: { x: 135, y: 1568, width: 76, fontSize: 90 },
    ment: { x: 135, y: 1940, width: 76, fontSize: 90 },
  },
  inherentGroups: {
    phys: { startX: 798, startY: 729, rowHeight: 63, pipGap: 71 },
    ref: { startX: 798, startY: 1104, rowHeight: 63, pipGap: 71 },
    soc: { startX: 798, startY: 1475, rowHeight: 63, pipGap: 71 },
    ment: { startX: 798, startY: 1843, rowHeight: 63, pipGap: 71 },
  },
  focusGroups: {
    combat: {
      startX: 409,
      startY: 2486,
      rowHeight: 62,
      pipGap: 70,
      rowOffsets: [0, 63, 123, 183, 243, 303, 363, 423, 483],
      colOffsets: [0, 70, 138, 206, 274],
    },
    education: {
      startX: 1222,
      startY: 2486,
      rowHeight: 62,
      pipGap: 70,
      rowOffsets: [0, 63, 123, 183, 243, 303, 363, 423, 483, 543],
      colOffsets: [0, 70, 138, 206, 274],
    },
    vehicles: {
      startX: 2029,
      startY: 2490,
      rowHeight: 62,
      pipGap: 70,
      rowOffsets: [0, 63, 123, 183, 243, 303],
      colOffsets: [0, 70, 138, 206, 274],
    },
  },
  learningFocusPips: {
    combat: { x: 106, y: 2395 },
    education: { x: 920, y: 2395 },
    vehicles: { x: 1720, y: 2395 },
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
