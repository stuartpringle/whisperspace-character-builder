import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { CharacterSheet } from "../../model/character";
import { formatCharacterPdfViewModel, type SkillsData } from "./format";
import { getGridX, getGridY, PDF_TEMPLATE, PDF_TEMPLATE_HEIGHT, PDF_TEMPLATE_WIDTH } from "./template";

const TEMPLATE_URL = new URL("../../../assets/character sheet blank.pdf", import.meta.url).toString();

export type { SkillsData } from "./format";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFilename(value: string): string {
  return value
    .trim()
    .replace(/[<>:\"/\\\\|?*\u0000-\u001F]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 80) || "character";
}

function toPdfX(pageWidth: number, x: number) {
  return (x / PDF_TEMPLATE_WIDTH) * pageWidth;
}

function toPdfY(pageHeight: number, yFromTop: number) {
  return pageHeight - (yFromTop / PDF_TEMPLATE_HEIGHT) * pageHeight;
}

function scaleFont(pageWidth: number, size: number) {
  return (size / PDF_TEMPLATE_WIDTH) * pageWidth;
}

function fitText(text: string, maxChars: number): string {
  const cleaned = String(text ?? "").trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

function fitTextToWidth(text: string, font: any, width: number, fontSize: number): string {
  const cleaned = String(text ?? "").trim();
  if (!cleaned) return "";
  if (font.widthOfTextAtSize(cleaned, fontSize) <= width) return cleaned;
  let candidate = cleaned;
  while (candidate.length > 1 && font.widthOfTextAtSize(`${candidate}…`, fontSize) > width) {
    candidate = candidate.slice(0, -1).trimEnd();
  }
  return `${candidate}…`;
}

function wrapTextToWidth(text: string, font: any, width: number, fontSize: number, maxLines: number): string[] {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, fontSize) <= width) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = word;
    if (lines.length === maxLines - 1) break;
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  if (words.join(" ") !== lines.join(" ")) {
    const last = lines[lines.length - 1] ?? "";
    lines[lines.length - 1] = fitTextToWidth(`${last}…`, font, width, fontSize);
  }
  return lines.slice(0, maxLines);
}

function drawTextBlock(
  page: PDFDocument["getPage"] extends (...args: any[]) => infer T ? T : never,
  text: string,
  x: number,
  y: number,
  width: number,
  font: any,
  fontSize: number,
  options?: { align?: "left" | "center"; maxChars?: number }
) {
  const maxChars = options?.maxChars ?? 80;
  const value = fitTextToWidth(fitText(text, maxChars), font, width, fontSize);
  const textWidth = font.widthOfTextAtSize(value, fontSize);
  const drawX =
    options?.align === "center" ? x + Math.max(0, (width - textWidth) / 2) : x;
  page.drawText(value, {
    x: drawX,
    y,
    size: fontSize,
    font,
    color: rgb(0.08, 0.08, 0.08),
  });
}

function drawWrappedTextBlock(
  page: PDFDocument["getPage"] extends (...args: any[]) => infer T ? T : never,
  text: string,
  x: number,
  y: number,
  width: number,
  font: any,
  fontSize: number,
  lineHeight: number,
  maxLines: number
) {
  const lines = wrapTextToWidth(text, font, width, fontSize, maxLines);
  lines.forEach((line, index) => {
    page.drawText(line, {
      x,
      y: y - index * lineHeight,
      size: fontSize,
      font,
      color: rgb(0.08, 0.08, 0.08),
    });
  });
}

function drawCenteredWrappedTextBlock(
  page: PDFDocument["getPage"] extends (...args: any[]) => infer T ? T : never,
  text: string,
  x: number,
  y: number,
  width: number,
  font: any,
  fontSize: number,
  lineHeight: number,
  maxLines: number
) {
  const lines = wrapTextToWidth(text, font, width, fontSize, maxLines);
  lines.forEach((line, index) => {
    const textWidth = font.widthOfTextAtSize(line, fontSize);
    page.drawText(line, {
      x: x + Math.max(0, (width - textWidth) / 2),
      y: y - index * lineHeight,
      size: fontSize,
      font,
      color: rgb(0.08, 0.08, 0.08),
    });
  });
}

function drawFilledPip(
  page: PDFDocument["getPage"] extends (...args: any[]) => infer T ? T : never,
  x: number,
  y: number,
  radius: number
) {
  page.drawCircle({
    x,
    y,
    size: radius,
    color: rgb(0.25, 0.25, 0.25),
  });
}

export async function downloadCharacterPdf(
  sheet: CharacterSheet,
  skillsData: SkillsData,
  derivedStats: { speed: number }
) {
  const templateBytes = await fetch(TEMPLATE_URL).then((response) => response.arrayBuffer());
  const pdfDoc = await PDFDocument.load(templateBytes);
  const page = pdfDoc.getPage(0);
  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const view = formatCharacterPdfViewModel(sheet, skillsData, derivedStats);

  drawTextBlock(
    page,
    view.name,
    toPdfX(pageWidth, PDF_TEMPLATE.header.name.x),
    toPdfY(pageHeight, PDF_TEMPLATE.header.name.y),
    toPdfX(pageWidth, PDF_TEMPLATE.header.name.width),
    fontBold,
    scaleFont(pageWidth, PDF_TEMPLATE.header.name.fontSize),
    { maxChars: 28 }
  );
  drawWrappedTextBlock(
    page,
    view.background,
    toPdfX(pageWidth, PDF_TEMPLATE.header.background.x),
    toPdfY(pageHeight, PDF_TEMPLATE.header.background.y),
    toPdfX(pageWidth, PDF_TEMPLATE.header.background.width),
    fontRegular,
    scaleFont(pageWidth, PDF_TEMPLATE.header.background.fontSize),
    scaleFont(pageWidth, PDF_TEMPLATE.header.background.fontSize + 10),
    2
  );
  drawWrappedTextBlock(
    page,
    view.motivation,
    toPdfX(pageWidth, PDF_TEMPLATE.header.motivation.x),
    toPdfY(pageHeight, PDF_TEMPLATE.header.motivation.y),
    toPdfX(pageWidth, PDF_TEMPLATE.header.motivation.width),
    fontRegular,
    scaleFont(pageWidth, PDF_TEMPLATE.header.motivation.fontSize),
    scaleFont(pageWidth, PDF_TEMPLATE.header.motivation.fontSize + 10),
    2
  );

  const pipRadius = (15 / PDF_TEMPLATE_WIDTH) * pageWidth;
  PDF_TEMPLATE.topStats.wounds.slice(0, view.wounds.light).forEach((pip) => {
    drawFilledPip(page, toPdfX(pageWidth, pip.x), toPdfY(pageHeight, pip.y), pipRadius);
  });
  PDF_TEMPLATE.topStats.wounds.slice(4, 4 + view.wounds.moderate).forEach((pip) => {
    drawFilledPip(page, toPdfX(pageWidth, pip.x), toPdfY(pageHeight, pip.y), pipRadius);
  });
  if (view.wounds.heavy > 0) {
    const pip = PDF_TEMPLATE.topStats.wounds[6];
    drawFilledPip(page, toPdfX(pageWidth, pip.x), toPdfY(pageHeight, pip.y), pipRadius);
  }
  PDF_TEMPLATE.topStats.stress.slice(0, view.stress).forEach((pip) => {
    drawFilledPip(page, toPdfX(pageWidth, pip.x), toPdfY(pageHeight, pip.y), pipRadius);
  });
  if (view.indomitable) {
    drawFilledPip(
      page,
      toPdfX(pageWidth, PDF_TEMPLATE.topStats.indomitable.x),
      toPdfY(pageHeight, PDF_TEMPLATE.topStats.indomitable.y),
      pipRadius
    );
  }
  drawFilledPip(
    page,
    toPdfX(pageWidth, PDF_TEMPLATE.learningFocusPips[view.learningFocus].x),
    toPdfY(pageHeight, PDF_TEMPLATE.learningFocusPips[view.learningFocus].y),
    pipRadius
  );

  drawTextBlock(
    page,
    String(view.cuf),
    toPdfX(pageWidth, PDF_TEMPLATE.topStats.cuf.x),
    toPdfY(pageHeight, PDF_TEMPLATE.topStats.cuf.y),
    toPdfX(pageWidth, PDF_TEMPLATE.topStats.cuf.width),
    fontBold,
    scaleFont(pageWidth, PDF_TEMPLATE.topStats.cuf.fontSize),
    { align: "center", maxChars: 3 }
  );
  drawTextBlock(
    page,
    String(view.speed),
    toPdfX(pageWidth, PDF_TEMPLATE.topStats.speed.x),
    toPdfY(pageHeight, PDF_TEMPLATE.topStats.speed.y),
    toPdfX(pageWidth, PDF_TEMPLATE.topStats.speed.width),
    fontBold,
    scaleFont(pageWidth, PDF_TEMPLATE.topStats.speed.fontSize),
    { align: "center", maxChars: 3 }
  );

  (Object.entries(PDF_TEMPLATE.attributes) as Array<[keyof typeof PDF_TEMPLATE.attributes, { x: number; y: number; width: number; fontSize: number }]>).forEach(
    ([key, field]) => {
      drawTextBlock(
        page,
        view.attributes[key],
        toPdfX(pageWidth, field.x),
        toPdfY(pageHeight, field.y),
        toPdfX(pageWidth, field.width),
        fontBold,
        scaleFont(pageWidth, field.fontSize),
        { align: "center", maxChars: 2 }
      );
    }
  );

  (Object.entries(PDF_TEMPLATE.inherentGroups) as Array<[keyof typeof PDF_TEMPLATE.inherentGroups, typeof PDF_TEMPLATE.inherentGroups.phys]>).forEach(
    ([key, group]) => {
      view.inherent[key].forEach((skill, rowIndex) => {
        for (let pipIndex = 0; pipIndex < skill.rank; pipIndex += 1) {
          drawFilledPip(
            page,
            toPdfX(pageWidth, getGridX(group, pipIndex)),
            toPdfY(pageHeight, getGridY(group, rowIndex)),
            pipRadius
          );
        }
      });
    }
  );

  (Object.entries(PDF_TEMPLATE.focusGroups) as Array<[keyof typeof PDF_TEMPLATE.focusGroups, typeof PDF_TEMPLATE.focusGroups.combat]>).forEach(
    ([key, group]) => {
      view.learned[key].forEach((skill, rowIndex) => {
        for (let pipIndex = 0; pipIndex < skill.rank; pipIndex += 1) {
          drawFilledPip(
            page,
            toPdfX(pageWidth, getGridX(group, pipIndex)),
            toPdfY(pageHeight, getGridY(group, rowIndex)),
            pipRadius
          );
        }
      });
    }
  );

  const weaponRows = view.weapons.length > 0 ? view.weapons : [{
    name: "-",
    type: "-",
    dc: "-",
    damage: "-",
    range: "-",
    ammo: "-",
    bulk: "-",
    special: "-",
  }];
  weaponRows.forEach((weapon, rowIndex) => {
    const weaponValues = [
      weapon.name,
      weapon.type,
      weapon.dc,
      weapon.damage,
      weapon.range,
      weapon.ammo,
      weapon.bulk,
      weapon.special,
    ];
    PDF_TEMPLATE.tables.weapon.columns.forEach((column, index) => {
      if (index === 1) {
        drawWrappedTextBlock(
          page,
          weaponValues[index] ?? "-",
          toPdfX(pageWidth, column.x + 8),
          toPdfY(pageHeight, PDF_TEMPLATE.tables.weapon.y + rowIndex * PDF_TEMPLATE.tables.weapon.rowHeight),
          toPdfX(pageWidth, column.width - 16),
          fontRegular,
          scaleFont(pageWidth, PDF_TEMPLATE.tables.weapon.fontSize),
          scaleFont(pageWidth, PDF_TEMPLATE.tables.weapon.fontSize),
          2
        );
        return;
      }
      drawTextBlock(
        page,
        weaponValues[index] ?? "-",
        toPdfX(pageWidth, column.x + 8),
        toPdfY(pageHeight, PDF_TEMPLATE.tables.weapon.y + rowIndex * PDF_TEMPLATE.tables.weapon.rowHeight),
        toPdfX(pageWidth, column.width - 16),
        index === 0 ? fontBold : fontRegular,
        scaleFont(pageWidth, PDF_TEMPLATE.tables.weapon.fontSize),
        {
          align: index >= 2 && index <= 6 ? "center" : "left",
          maxChars: index === 0 ? 20 : index === 7 ? 18 : 10,
        }
      );
    });
  });

  const armourValues = [
    view.armour.name,
    view.armour.protection,
    view.armour.durability,
    view.armour.bulk,
    view.armour.special,
  ];
  PDF_TEMPLATE.tables.armour.columns.forEach((column, index) => {
    if (index === 0) {
      drawWrappedTextBlock(
        page,
        armourValues[index] ?? "-",
        toPdfX(pageWidth, column.x + 8),
        toPdfY(pageHeight, PDF_TEMPLATE.tables.armour.y + 8),
        toPdfX(pageWidth, column.width - 16),
        fontBold,
        scaleFont(pageWidth, PDF_TEMPLATE.tables.armour.fontSize),
        scaleFont(pageWidth, PDF_TEMPLATE.tables.armour.lineHeight),
        2
      );
      return;
    }
    drawTextBlock(
      page,
      armourValues[index] ?? "-",
      toPdfX(pageWidth, column.x + 8),
      toPdfY(pageHeight, PDF_TEMPLATE.tables.armour.y),
      toPdfX(pageWidth, column.width - 16),
      fontRegular,
      scaleFont(pageWidth, PDF_TEMPLATE.tables.armour.fontSize),
      { align: index >= 1 && index <= 3 ? "center" : "left", maxChars: 18 }
    );
  });

  view.feats.forEach((feat, index) => {
    drawTextBlock(
      page,
      feat,
      toPdfX(pageWidth, PDF_TEMPLATE.tables.feats.x),
      toPdfY(pageHeight, PDF_TEMPLATE.tables.feats.y + index * PDF_TEMPLATE.tables.feats.lineHeight),
      toPdfX(pageWidth, PDF_TEMPLATE.tables.feats.width),
      fontRegular,
      scaleFont(pageWidth, PDF_TEMPLATE.tables.feats.fontSize),
      { maxChars: 72 }
    );
  });

  view.inventory.forEach((item, index) => {
    drawWrappedTextBlock(
      page,
      item,
      toPdfX(pageWidth, PDF_TEMPLATE.tables.inventory.x),
      toPdfY(pageHeight, PDF_TEMPLATE.tables.inventory.y + index * PDF_TEMPLATE.tables.inventory.lineHeight),
      toPdfX(pageWidth, PDF_TEMPLATE.tables.inventory.width),
      fontRegular,
      scaleFont(pageWidth, PDF_TEMPLATE.tables.inventory.fontSize),
      scaleFont(pageWidth, PDF_TEMPLATE.tables.inventory.fontSize + 10),
      1
    );
  });

  drawTextBlock(
    page,
    view.cash,
    toPdfX(pageWidth, PDF_TEMPLATE.tables.cash.x),
    toPdfY(pageHeight, PDF_TEMPLATE.tables.cash.y),
    toPdfX(pageWidth, PDF_TEMPLATE.tables.cash.width),
    fontBold,
    scaleFont(pageWidth, PDF_TEMPLATE.tables.cash.fontSize),
    { align: "center", maxChars: 8 }
  );

  const bytes = await pdfDoc.save();
  const byteArray = Uint8Array.from(bytes);
  downloadBlob(
    new Blob([byteArray], { type: "application/pdf" }),
    `${sanitizeFilename(view.name)}.pdf`
  );
}
