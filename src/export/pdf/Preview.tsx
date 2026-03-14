import type { CSSProperties } from "react";
import type { CharacterSheet } from "../../model/character";
import { formatCharacterPdfViewModel, type CharacterPdfViewModel, type SkillsData } from "./format";
import { PDF_TEMPLATE, PDF_TEMPLATE_HEIGHT, PDF_TEMPLATE_WIDTH } from "./template";

const TEMPLATE_PNG_URL = new URL("../../../assets/character sheet blank.png", import.meta.url).toString();

type PreviewProps = {
  sheet: CharacterSheet;
  skillsData: SkillsData;
  derivedStats: { speed: number };
  templateImageUrl?: string;
};

function wrapPreviewText(text: string, width: number, fontSize: number, maxLines: number): string[] {
  const cleaned = String(text ?? "").trim();
  if (!cleaned) return [];
  const words = cleaned.split(/\s+/).filter(Boolean);
  const approxCharsPerLine = Math.max(6, Math.floor(width / Math.max(fontSize * 0.58, 1)));
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= approxCharsPerLine) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    if (lines.length >= maxLines - 1) break;
  }
  if (lines.length < maxLines && current) lines.push(current);
  const joined = lines.join(" ").trim();
  if (joined !== cleaned) {
    const lastIndex = lines.length - 1;
    if (lastIndex >= 0) {
      const last = lines[lastIndex];
      lines[lastIndex] = last.length > approxCharsPerLine ? `${last.slice(0, Math.max(0, approxCharsPerLine - 1)).trimEnd()}…` : `${last}…`;
    }
  }
  return lines.slice(0, maxLines);
}

function TextBlock({
  x,
  y,
  width,
  fontSize,
  bold,
  align = "left",
  text,
  maxLines = 1,
  lineHeight,
}: {
  x: number;
  y: number;
  width: number;
  fontSize: number;
  bold?: boolean;
  align?: "left" | "center";
  text: string;
  maxLines?: number;
  lineHeight?: number;
}) {
  const lines = wrapPreviewText(text, width, fontSize, maxLines);
  if (lines.length === 0) return null;
  const anchor = align === "center" ? "middle" : "start";
  const baseX = align === "center" ? x + width / 2 : x;
  const step = lineHeight ?? fontSize * 1.1;
  return (
    <text
      x={baseX}
      y={y}
      fontSize={fontSize}
      fontWeight={bold ? 700 : 400}
      textAnchor={anchor}
      fill="#111"
      fontFamily="Helvetica, Arial, sans-serif"
    >
      {lines.map((line, index) => (
        <tspan key={`${line}-${index}`} x={baseX} dy={index === 0 ? 0 : step}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

function Pip({ x, y, radius = 13.5 }: { x: number; y: number; radius?: number }) {
  return <circle cx={x} cy={y} r={radius} fill="#3f3f3f" />;
}

function renderWeaponRows(view: CharacterPdfViewModel) {
  const rows =
    view.weapons.length > 0
      ? view.weapons
      : [{ name: "-", type: "-", dc: "-", damage: "-", range: "-", ammo: "-", bulk: "-", special: "-" }];
  return rows.slice(0, 2).flatMap((weapon, rowIndex) => {
    const y = PDF_TEMPLATE.tables.weapon.y + rowIndex * PDF_TEMPLATE.tables.weapon.rowHeight;
    const values = [weapon.name, weapon.type, weapon.dc, weapon.damage, weapon.range, weapon.ammo, weapon.bulk, weapon.special];
    return PDF_TEMPLATE.tables.weapon.columns.map((column, index) => (
      <TextBlock
        key={`weapon-${rowIndex}-${index}`}
        x={column.x + 8}
        y={index === 1 ? y - 8 : y}
        width={column.width - 16}
        fontSize={index === 1 ? 15 : PDF_TEMPLATE.tables.weapon.fontSize}
        bold={index === 0}
        align={index >= 2 && index <= 6 ? "center" : "left"}
        maxLines={index === 1 ? 2 : 1}
        lineHeight={index === 1 ? 16 : undefined}
        text={values[index] ?? "-"}
      />
    ));
  });
}

function renderArmourRow(view: CharacterPdfViewModel) {
  const values = [view.armour.name, view.armour.protection, view.armour.durability, view.armour.bulk, view.armour.special];
  return PDF_TEMPLATE.tables.armour.columns.map((column, index) => {
    if (index === 0) {
      return (
        <TextBlock
          key="armour-name"
          x={column.x + 8}
          y={PDF_TEMPLATE.tables.armour.y + 8}
          width={column.width - 16}
          fontSize={PDF_TEMPLATE.tables.armour.fontSize}
          lineHeight={PDF_TEMPLATE.tables.armour.lineHeight}
          bold
          maxLines={2}
          text={values[index] ?? "-"}
        />
      );
    }
    return (
      <TextBlock
        key={`armour-${index}`}
        x={column.x + 8}
        y={PDF_TEMPLATE.tables.armour.y}
        width={column.width - 16}
        fontSize={PDF_TEMPLATE.tables.armour.fontSize}
        align={index >= 1 && index <= 3 ? "center" : "left"}
        text={values[index] ?? "-"}
      />
    );
  });
}

export function CharacterPrintPreview({ sheet, skillsData, derivedStats, templateImageUrl }: PreviewProps) {
  const view = formatCharacterPdfViewModel(sheet, skillsData, derivedStats);

  const svgStyle: CSSProperties = {
    display: "block",
    width: "100%",
    height: "auto",
    background: "#fff",
  };

  return (
    <div className="print-preview-frame">
      <svg
        viewBox={`0 0 ${PDF_TEMPLATE_WIDTH} ${PDF_TEMPLATE_HEIGHT}`}
        role="img"
        aria-label={`Print preview for ${view.name}`}
        className="print-preview-svg"
        style={svgStyle}
      >
        <image href={templateImageUrl ?? TEMPLATE_PNG_URL} x={0} y={0} width={PDF_TEMPLATE_WIDTH} height={PDF_TEMPLATE_HEIGHT} />

        <TextBlock {...PDF_TEMPLATE.header.name} text={view.name} bold />
        <TextBlock {...PDF_TEMPLATE.header.background} text={view.background} maxLines={2} lineHeight={PDF_TEMPLATE.header.background.fontSize + 10} />
        <TextBlock {...PDF_TEMPLATE.header.motivation} text={view.motivation} maxLines={2} lineHeight={PDF_TEMPLATE.header.motivation.fontSize + 10} />

        {PDF_TEMPLATE.topStats.wounds.slice(0, view.wounds.light).map((pip, index) => <Pip key={`wound-light-${index}`} x={pip.x} y={pip.y} />)}
        {PDF_TEMPLATE.topStats.wounds.slice(4, 4 + view.wounds.moderate).map((pip, index) => <Pip key={`wound-moderate-${index}`} x={pip.x} y={pip.y} />)}
        {view.wounds.heavy > 0 ? <Pip x={PDF_TEMPLATE.topStats.wounds[6].x} y={PDF_TEMPLATE.topStats.wounds[6].y} /> : null}
        {PDF_TEMPLATE.topStats.stress.slice(0, view.stress).map((pip, index) => <Pip key={`stress-${index}`} x={pip.x} y={pip.y} />)}
        {view.indomitable ? <Pip x={PDF_TEMPLATE.topStats.indomitable.x} y={PDF_TEMPLATE.topStats.indomitable.y} /> : null}
        <Pip x={PDF_TEMPLATE.learningFocusPips[view.learningFocus].x} y={PDF_TEMPLATE.learningFocusPips[view.learningFocus].y} />

        <TextBlock {...PDF_TEMPLATE.topStats.cuf} text={String(view.cuf)} bold align="center" />
        <TextBlock {...PDF_TEMPLATE.topStats.speed} text={String(view.speed)} bold align="center" />

        {(Object.entries(PDF_TEMPLATE.attributes) as Array<[keyof typeof PDF_TEMPLATE.attributes, (typeof PDF_TEMPLATE.attributes)[keyof typeof PDF_TEMPLATE.attributes]]>).map(([key, field]) => (
          <TextBlock key={key} x={field.x} y={field.y} width={field.width} fontSize={field.fontSize} text={view.attributes[key]} bold align="center" />
        ))}

        {(Object.entries(PDF_TEMPLATE.inherentGroups) as Array<[keyof typeof PDF_TEMPLATE.inherentGroups, (typeof PDF_TEMPLATE.inherentGroups)[keyof typeof PDF_TEMPLATE.inherentGroups]]>).flatMap(([key, group]) =>
          view.inherent[key].flatMap((skill, rowIndex) =>
            Array.from({ length: skill.rank }, (_, pipIndex) => (
              <Pip key={`${key}-${skill.label}-${pipIndex}`} x={group.startX + pipIndex * group.pipGap} y={group.startY + rowIndex * group.rowHeight} />
            ))
          )
        )}

        {(Object.entries(PDF_TEMPLATE.focusGroups) as Array<[keyof typeof PDF_TEMPLATE.focusGroups, (typeof PDF_TEMPLATE.focusGroups)[keyof typeof PDF_TEMPLATE.focusGroups]]>).flatMap(([key, group]) =>
          view.learned[key].flatMap((skill, rowIndex) =>
            Array.from({ length: skill.rank }, (_, pipIndex) => (
              <Pip key={`${key}-${skill.label}-${pipIndex}`} x={group.startX + pipIndex * group.pipGap} y={group.startY + rowIndex * group.rowHeight} />
            ))
          )
        )}

        {renderWeaponRows(view)}
        {renderArmourRow(view)}

        {view.feats.map((feat, index) => (
          <TextBlock
            key={`feat-${index}`}
            x={PDF_TEMPLATE.tables.feats.x}
            y={PDF_TEMPLATE.tables.feats.y + index * PDF_TEMPLATE.tables.feats.lineHeight}
            width={PDF_TEMPLATE.tables.feats.width}
            fontSize={PDF_TEMPLATE.tables.feats.fontSize}
            text={feat}
          />
        ))}

        {view.inventory.map((item, index) => (
          <TextBlock
            key={`inventory-${index}`}
            x={PDF_TEMPLATE.tables.inventory.x}
            y={PDF_TEMPLATE.tables.inventory.y + index * PDF_TEMPLATE.tables.inventory.lineHeight}
            width={PDF_TEMPLATE.tables.inventory.width}
            fontSize={PDF_TEMPLATE.tables.inventory.fontSize}
            text={item}
          />
        ))}

        <TextBlock {...PDF_TEMPLATE.tables.cash} text={view.cash} bold align="center" />
      </svg>
    </div>
  );
}
