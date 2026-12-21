export const COMMUNITY_GUIDELINES_URL = "https://whisperspace.com/community-guidelines";

/** A line for "share publicly?" confirmations: where the rules for shared content are. */
export function GuidelinesNote() {
  return (
    <p className="muted small">
      Shared content must follow the{" "}
      <a href={COMMUNITY_GUIDELINES_URL} target="_blank" rel="noopener">
        community guidelines
      </a>
      .
    </p>
  );
}
