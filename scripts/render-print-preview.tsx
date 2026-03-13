import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createPlatformClient } from "@whisperspace/sdk/platform-client";
import { CharacterPrintPreview } from "../src/export/pdf/Preview";
import { deriveCharacterStats } from "../src/platform/derive";
import type { CharacterSheet } from "../src/model/character";
import type { SkillsData } from "../src/model/skills";

const CHARACTER_ID = process.argv[2];

if (!CHARACTER_ID) {
  console.error("Usage: npm run preview:render -- <public-character-id>");
  process.exit(1);
}

const outDir = path.resolve(process.cwd(), ".codex/previews");
const htmlPath = path.join(outDir, `${CHARACTER_ID}.html`);
const svgPath = path.join(outDir, `${CHARACTER_ID}.svg`);
const pngPath = path.resolve(process.cwd(), "assets", `character-${CHARACTER_ID}.png`);
const templatePath = path.resolve(process.cwd(), "assets/character sheet blank.png");
const execFileAsync = promisify(execFile);

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function main() {
  const platformClient = createPlatformClient({
    characterApiBase: "https://rules-api.whisperspace.com/character-api",
    rulesApiBase: "https://rules-api.whisperspace.com/rules-api/latest",
    calcApiBase: "https://rules-api.whisperspace.com/rules-api/calc",
    credentials: "omit",
    requestCredentials: {
      rules: "omit",
      calc: "omit",
      character: "omit",
    },
  });

  const [sheet, skillsData, templatePng] = await Promise.all([
    platformClient.getCharacter(CHARACTER_ID) as Promise<CharacterSheet>,
    platformClient.getRulesAsset<SkillsData>("skills.json"),
    readFile(templatePath),
  ]);

  const derived = await deriveCharacterStats(platformClient, sheet, skillsData, {
    speed: 0,
    capacity: 0,
  });

  const templateDataUrl = `data:image/png;base64,${templatePng.toString("base64")}`;
  const body = renderToStaticMarkup(
    <CharacterPrintPreview
      sheet={sheet}
      skillsData={skillsData}
      derivedStats={{ speed: derived.speed }}
      templateImageUrl={templateDataUrl}
    />
  );
  const svgMarkupMatch = body.match(/<svg[\s\S]*<\/svg>/i);
  if (!svgMarkupMatch) {
    throw new Error("Failed to extract SVG preview markup");
  }
  const svgMarkup = svgMarkupMatch[0];

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(sheet.name || "Character")} Print Preview</title>
    <style>
      :root { color-scheme: light; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: system-ui, sans-serif;
        background: #0e1628;
        color: #f5f7fb;
        padding: 24px;
      }
      .page {
        display: grid;
        gap: 18px;
        justify-items: center;
      }
      .meta {
        width: min(1120px, 100%);
        display: flex;
        justify-content: space-between;
        gap: 16px;
        align-items: center;
        flex-wrap: wrap;
      }
      .meta h1 {
        margin: 0;
        font-size: 1.15rem;
      }
      .meta p {
        margin: 0;
        color: rgba(245, 247, 251, 0.72);
      }
      .print-preview-frame {
        width: min(1120px, 100%);
        background: #fff;
        box-shadow: 0 24px 70px rgba(0, 0, 0, 0.45);
      }
      .print-preview-svg {
        display: block;
        width: 100%;
        height: auto;
      }
    </style>
  </head>
  <body>
    <div class="page">
      <div class="meta">
        <div>
          <h1>${escapeHtml(sheet.name || "Unnamed Character")}</h1>
          <p>Whisperspace print preview for character ${escapeHtml(CHARACTER_ID)}</p>
        </div>
        <p>Speed ${escapeHtml(String(derived.speed))}</p>
      </div>
      ${body}
    </div>
  </body>
</html>`;

  await mkdir(outDir, { recursive: true });
  await writeFile(htmlPath, html, "utf8");
  await writeFile(svgPath, svgMarkup, "utf8");
  await execFileAsync("convert", [svgPath, pngPath]);
  console.log(JSON.stringify({ htmlPath, svgPath, pngPath }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
