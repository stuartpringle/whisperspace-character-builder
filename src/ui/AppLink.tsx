import type { MouseEvent, ReactNode } from "react";

/** A plain left click (no modifier keys): the app handles it; others open a new tab as usual. */
export const plainClick = (event: MouseEvent) => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** A link to a page of the app: a real href (copy, open in a new tab) and in-app navigation. */
export function AppLink({ href, navigate, className, children }: { href: string; navigate: (href: string) => unknown; className?: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className={className}
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        void navigate(href);
      }}
    >
      {children}
    </a>
  );
}
