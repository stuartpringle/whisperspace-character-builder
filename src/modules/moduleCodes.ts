// Codes for a locked module as a spreadsheet, for a shop, a mail merge or a printer.
import { redeemPath, type ModuleCode } from "@whisperspace/sdk/platform-client";
import { toCsv } from "../model/csv";

const STATUS: Record<ModuleCode["status"], string> = { unused: "Not used", used: "Used", cancelled: "Cancelled" };

/** Someone else's words (a name, an order number) that a spreadsheet would run as a formula stay words. */
const words = (value: string | null) => (value && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value ?? "");

export function moduleCodesCsv(codes: ModuleCode[], origin: string): string {
  return toCsv([
    ["Code", "Link", "Status", "Used on", "Used by", "Order"],
    ...codes.map((c) => [c.code ?? "", c.code ? `${origin}${redeemPath(c.code)}` : "", STATUS[c.status], c.usedAt?.slice(0, 10) ?? "", words(c.usedBy), words(c.reference)]),
  ]);
}
