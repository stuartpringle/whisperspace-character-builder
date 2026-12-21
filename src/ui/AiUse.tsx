import { CONTENT_AI_NOTE_MAX, contentAiLabel, type ContentAiMade, type ContentAiUse } from "@whisperspace/sdk";

// AI use on an NPC or homebrew entry (sdk contentAi.ts): the editors' "Made with AI" box with its
// note, and the small label shown wherever the entry is.

export const AI_POLICY_URL = "https://whisperspace.com/ai-policy";

type AiFields = { aiUse?: ContentAiUse; aiNote?: string };

/** The author's word on AI use, and what the API knows (shown, not editable). */
export function AiUseField({ value, aiMade, onChange, noun }: { value: AiFields; aiMade?: ContentAiMade; onChange: (next: AiFields) => void; noun: string }) {
  const known = [aiMade?.statBlock ? "drafted its stat block" : null, aiMade?.pictures ? "drew its pictures" : null].filter(Boolean);
  return (
    <fieldset className="ai-use-field">
      <legend>AI use</legend>
      <label className="inline homebrew-share">
        <input type="checkbox" checked={value.aiUse === "some"} onChange={(e) => onChange(e.target.checked ? { aiUse: "some", aiNote: value.aiNote } : {})} />
        <span>Made with AI</span>
      </label>
      {value.aiUse === "some" ? (
        <label className="homebrew-field">
          <span>What AI was used for (optional)</span>
          <input value={value.aiNote ?? ""} maxLength={CONTENT_AI_NOTE_MAX} placeholder="e.g. The description was written with AI" onChange={(e) => onChange({ aiUse: "some", aiNote: e.target.value || undefined })} />
        </label>
      ) : null}
      <p className="muted small">
        {known.length ? <>Our AI tool {known.join(" and ")}, so it shows as made with AI either way. </> : null}
        Shown with this {noun} wherever it's listed. Official content, and modules made without AI, can't include it. See the <a href={AI_POLICY_URL} target="_blank" rel="noopener">AI use policy</a>.
      </p>
    </fieldset>
  );
}

/**
 * A small "AI" label with what was made with AI in its tooltip (`full`: says it all, for a page of
 * its own); nothing when nothing was.
 */
export function AiLabel({ item, full }: { item: { aiUse?: ContentAiUse | null; aiNote?: string | null; aiMade?: ContentAiMade | null } | null | undefined; full?: boolean }) {
  const label = contentAiLabel(item);
  if (!label) return null;
  return full ? <small className="tag-chip ai-chip">{label}</small> : <small className="tag-chip ai-chip" title={label} aria-label={label}>AI</small>;
}
