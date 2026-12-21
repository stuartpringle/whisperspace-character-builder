import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, makeZip } from "../src/export/zip";

test("crc32 matches the standard value", () => {
  assert.equal(crc32(new TextEncoder().encode("hello")), 0x3610a686);
});

test("makeZip writes a zip that Python's zipfile reads back", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ws-zip-"));
  const md = new TextEncoder().encode("# Café\n\n![Map](map.png)\n");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const file = join(dir, "a.zip");
  writeFileSync(file, makeZip([{ name: "café.md", data: md }, { name: "pictures/map.png", data: png }]));
  const check = "import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps({i.filename: list(z.read(i)) for i in z.infolist()}))";
  let out: string;
  try {
    out = execFileSync("python3", ["-I", "-c", check, file], { encoding: "utf8" });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return t.skip("python3 isn't installed");
    throw err;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.deepEqual(JSON.parse(out), { "café.md": [...md], "pictures/map.png": [...png] });
});
