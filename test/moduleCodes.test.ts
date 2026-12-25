import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCsv } from "../src/model/csv.ts";
import { moduleCodesCsv } from "../src/modules/moduleCodes.ts";

test("codes as a spreadsheet: a link each, who used them, and no formulas from other people's words", () => {
  const rows = parseCsv(
    moduleCodesCsv(
      [
        { code: "BCDF-GHJK-LMNP-QRST", reference: null, status: "unused", usedAt: null, usedBy: null },
        { code: "2345-GHJK-LMNP-QRST", reference: "=1+1", status: "used", usedAt: "2026-12-25T22:00:00+00:00", usedBy: "-Bodie" },
        { code: null, reference: "1001", status: "cancelled", usedAt: null, usedBy: null },
      ],
      "https://builder.example",
    ),
  );
  assert.deepEqual(rows, [
    ["Code", "Link", "Status", "Used on", "Used by", "Order"],
    ["BCDF-GHJK-LMNP-QRST", "https://builder.example/redeem#BCDF-GHJK-LMNP-QRST", "Not used", "", "", ""],
    ["2345-GHJK-LMNP-QRST", "https://builder.example/redeem#2345-GHJK-LMNP-QRST", "Used", "2026-12-25", "'-Bodie", "'=1+1"],
    ["", "", "Cancelled", "", "", "1001"],
  ]);
});
