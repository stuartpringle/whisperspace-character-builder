import { CAMPAIGN_QUEST_STATUS_LABEL, CAMPAIGN_STANDING_LABEL, type Campaign } from "@whisperspace/sdk/platform-client";

/**
 * A campaign as Markdown, for a recap or a backup: about, quests, session log and factions (what
 * the reader can see: a player's campaign holds only what was shown to them). GM notes only for
 * the GM, and only when asked.
 */
export function campaignToMarkdown(campaign: Campaign, options: { gmNotes?: boolean } = {}): string {
  const { state } = campaign;
  const out: string[] = [`# ${campaign.name}`];
  if (campaign.description?.trim()) out.push(campaign.description.trim());
  if (state.quests.length) {
    out.push("## Quests");
    for (const q of state.quests) out.push(`- **${q.title}** (${CAMPAIGN_QUEST_STATUS_LABEL[q.status]})${q.notes?.trim() ? `\n\n  ${q.notes.trim().replace(/\n/g, "\n  ")}` : ""}`);
  }
  if (state.log.length) {
    out.push("## Session log");
    for (const e of state.log) out.push(`### ${e.date}: ${e.title}${e.kind === "milestone" ? " (milestone)" : ""}${e.text?.trim() ? `\n\n${e.text.trim()}` : ""}`);
  }
  if (state.factions.length) {
    out.push("## Factions");
    for (const f of state.factions) out.push(`- **${f.name}**: ${CAMPAIGN_STANDING_LABEL[f.standing]}${f.notes?.trim() ? `\n\n  ${f.notes.trim().replace(/\n/g, "\n  ")}` : ""}`);
  }
  if (options.gmNotes && state.notes?.trim()) out.push("## GM notes", state.notes.trim());
  return `${out.join("\n\n")}\n`;
}
