import { CAMPAIGN_QUEST_STATUS_LABEL, CAMPAIGN_STANDING_LABEL, loreLinksAsText, partyItemText, shopSummary, type Campaign } from "@whisperspace/sdk/platform-client";

/**
 * A campaign as Markdown, for a recap or a backup: about, the party, quests, session log, factions,
 * lore and merchants (what the reader can see: a player's campaign holds only what was shown to
 * them). Lore links become their words. GM notes only for the GM, and only when asked.
 */
export function campaignToMarkdown(campaign: Campaign, options: { gmNotes?: boolean } = {}): string {
  const { state } = campaign;
  const text = (t: string | undefined) => loreLinksAsText(t?.trim() ?? "");
  const indent = (t: string | undefined) => (t?.trim() ? `\n\n  ${text(t).replace(/\n/g, "\n  ")}` : "");
  const out: string[] = [`# ${campaign.name}`];
  if (campaign.description?.trim()) out.push(text(campaign.description));
  const party = state.party;
  if (party && (party.credits || party.items.length || party.ship)) {
    out.push("## The party");
    out.push(`Credits: ${party.credits.toLocaleString("en-US")} cr`);
    if (party.items.length) out.push(party.items.map((i) => `- ${partyItemText(i)}`).join("\n"));
    if (party.ship) out.push(`Ship: **${party.ship.name}**${party.ship.notes?.trim() ? `\n\n${party.ship.notes.trim()}` : ""}`);
  }
  if (state.quests.length) {
    out.push("## Quests");
    for (const q of state.quests) out.push(`- **${q.title}** (${CAMPAIGN_QUEST_STATUS_LABEL[q.status]})${indent(q.notes)}`);
  }
  if (state.log.length) {
    out.push("## Session log");
    for (const e of state.log) out.push(`### ${e.date}: ${e.title}${e.kind === "milestone" ? " (milestone)" : ""}${e.text?.trim() ? `\n\n${text(e.text)}` : ""}`);
  }
  if (state.factions.length) {
    out.push("## Factions");
    for (const f of state.factions) out.push(`- **${f.name}**: ${CAMPAIGN_STANDING_LABEL[f.standing]}${indent(f.notes)}`);
  }
  if (state.lore?.length) {
    out.push("## Lore");
    for (const l of state.lore) out.push(`- **${l.name}**${indent(l.text)}`);
  }
  if (state.merchants?.length) {
    out.push("## Merchants");
    for (const m of state.merchants) out.push(`- **${m.name}**${shopSummary(m.shop) ? ` (${shopSummary(m.shop)})` : ""}${indent(m.notes)}`);
  }
  if (options.gmNotes && state.notes?.trim()) out.push("## GM notes", text(state.notes));
  return `${out.join("\n\n")}\n`;
}
