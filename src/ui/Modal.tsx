import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// The builder's dialog: a backdrop (click outside closes, but only when the press both started
// and ended outside, so selecting text inside doesn't close it), a card with a title and a
// Close button. Escape closes; focus moves into the dialog, Tab stays inside it, and focus
// returns to where it was when the dialog closes. It renders into <body>, so a dialog opened
// from inside a section isn't painted over by later sections (their own stacking contexts).

type Props = {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** Extra classes for the card, e.g. "preview-modal-card". */
  cardClassName?: string;
  /** Disables closing (Close, backdrop, Escape), e.g. while something is in progress. */
  closeDisabled?: boolean;
  titleAs?: "h2" | "h3";
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ title, onClose, children, cardClassName, closeDisabled = false, titleAs: Title = "h2" }: Props) {
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const pressStartedOutside = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeDisabledRef = useRef(closeDisabled);
  closeDisabledRef.current = closeDisabled;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const card = cardRef.current;
    // A [data-autofocus] element, else the first field, else the card itself (not the Close button).
    const first =
      card?.querySelector<HTMLElement>("[data-autofocus]") ??
      card?.querySelector<HTMLElement>("input:not([disabled]), select:not([disabled]), textarea:not([disabled])");
    (first ?? card)?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!closeDisabledRef.current) {
          event.stopPropagation();
          onCloseRef.current();
        }
        return;
      }
      if (event.key !== "Tab" || !card) return;
      const items = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === firstItem || document.activeElement === card)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      className="modal"
      onPointerDown={(event) => {
        pressStartedOutside.current = event.target === event.currentTarget;
      }}
      onPointerUp={(event) => {
        const endedOutside = event.target === event.currentTarget;
        if (pressStartedOutside.current && endedOutside && !closeDisabled) onClose();
        pressStartedOutside.current = false;
      }}
      onPointerCancel={() => {
        pressStartedOutside.current = false;
      }}
    >
      <div
        ref={cardRef}
        className={`modal-card cut-corner-padded${cardClassName ? ` ${cardClassName}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <Title id={titleId}>{title}</Title>
          <button className="ghost" onClick={onClose} disabled={closeDisabled}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
