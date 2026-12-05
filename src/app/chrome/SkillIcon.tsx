
/** Icon for an attribute or learning-focus skill group. */
export function SkillIcon({ group }: { group: string }) {

    if (group === "phys") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 15c1-2 3-3 5-3h3v3a5 5 0 0 1-5 5H7v-5Z" fill="currentColor" />
          <path d="M17 5h-2a3 3 0 0 0-3 3v2h3a4 4 0 0 0 4-4V5h-2Z" fill="currentColor" />
        </svg>
      );
    }
    if (group === "ref") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" fill="none" />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      );
    }
    if (group === "soc") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="9" cy="9" r="3" fill="currentColor" />
          <circle cx="16" cy="10" r="2.5" fill="currentColor" opacity="0.85" />
          <path d="M4 18a5 5 0 0 1 10 0H4Z" fill="currentColor" />
          <path d="M13.5 18a4 4 0 0 1 6.5-2.8V18h-6.5Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    if (group === "ment") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3a7 7 0 0 0-7 7c0 3 2 4.5 3 5.5V19h8v-3.5c1-1 3-2.5 3-5.5a7 7 0 0 0-7-7Z" fill="currentColor" />
          <rect x="9" y="20" width="6" height="2" rx="1" fill="currentColor" />
        </svg>
      );
    }
    if (group === "combat") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 18 8-8 4 4-8 8H6v-4Z" fill="currentColor" />
          <path d="m13 7 2-2 4 4-2 2-4-4Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    if (group === "education") {
      return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 9 12 4l9 5-9 5-9-5Z" fill="currentColor" />
          <path d="M6 12v4l6 3 6-3v-4l-6 3-6-3Z" fill="currentColor" opacity="0.85" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="10" width="16" height="8" rx="2" fill="currentColor" />
        <rect x="7" y="6" width="4" height="4" rx="1" fill="currentColor" opacity="0.85" />
        <rect x="13" y="6" width="4" height="4" rx="1" fill="currentColor" opacity="0.85" />
      </svg>
    );
}
