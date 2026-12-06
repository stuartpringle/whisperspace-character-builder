import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

// The builder's dropdown menu: a button that opens a short list of actions ("More", "⋯").
// Click outside, Escape or picking an item closes it; arrow keys, Home and End move between
// items; focus returns to the button when it closes from the keyboard. It slides sideways or
// opens upwards when it would otherwise run off the screen.

export type MenuItem = {
  label: ReactNode;
  /** An action; or give `href` for a link. */
  onSelect?: () => void;
  href?: string;
  /** Marks the item as the current page (links). */
  current?: boolean;
  danger?: boolean;
  disabled?: boolean;
  /** Shown under the label, smaller. */
  hint?: ReactNode;
};

/** A small heading that groups the items after it. */
export type MenuHeading = { heading: string };

type Entry = MenuItem | MenuHeading;
const isHeading = (e: Entry): e is MenuHeading => "heading" in e;

type Props = {
  /** The button's content, e.g. "More" or "⋯". */
  label: ReactNode;
  /** Accessible name when the label is only a symbol. */
  ariaLabel?: string;
  /** Items; false/null entries are skipped, so callers can write `cond && {...}`. */
  items: Array<Entry | false | null | undefined>;
  buttonClassName?: string;
  /** Which edge of the button the menu lines up with. */
  align?: "start" | "end";
  disabled?: boolean;
};

export function Menu({ label, ariaLabel, items, buttonClassName = "ghost", align = "start", disabled }: Props) {
  const shown = items.filter((i): i is Entry => Boolean(i));
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [nudge, setNudge] = useState(0);
  const [up, setUp] = useState(false);

  // Keep the open menu on screen: slide it sideways, open it upwards if there's no room below.
  useLayoutEffect(() => {
    if (!open) {
      setNudge(0);
      setUp(false);
      return;
    }
    const list = listRef.current;
    if (!list) return;
    const rect = list.getBoundingClientRect();
    const edge = 8;
    if (rect.left < edge) setNudge(edge - rect.left);
    else if (rect.right > window.innerWidth - edge) setNudge(window.innerWidth - edge - rect.right);
    const above = buttonRef.current?.getBoundingClientRect().top ?? 0;
    if (rect.bottom > window.innerHeight - edge && above > rect.height + 16) setUp(true);
  }, [open]);

  const itemEls = () => Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    itemEls()[0]?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close(true);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onMenuKey = (event: React.KeyboardEvent) => {
    const els = itemEls();
    const at = els.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      event.preventDefault();
      els[(to + els.length) % els.length]?.focus();
    };
    if (event.key === "ArrowDown") move(at + 1);
    else if (event.key === "ArrowUp") move(at - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(els.length - 1);
    else if (event.key === "Tab") setOpen(false);
  };

  if (!shown.length) return null;
  return (
    <div className="menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {label}
      </button>
      {open ? (
        <div ref={listRef} id={menuId} role="menu" className={`menu-list menu-${align}${up ? " menu-up" : ""}`}
          style={nudge ? { transform: `translateX(${nudge}px)` } : undefined}
          onKeyDown={onMenuKey}
        >
          {shown.map((item, i) =>
            isHeading(item) ? (
              <p key={i} className="menu-heading" role="presentation">{item.heading}</p>
            ) : item.href ? (
              <a
                key={i}
                role="menuitem"
                href={item.href}
                className={`menu-item${item.current ? " current" : ""}`}
                aria-current={item.current ? "page" : undefined}
                onClick={(event) => {
                  setOpen(false);
                  if (item.onSelect && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
                    event.preventDefault();
                    item.onSelect();
                  }
                }}
              >
                <span>{item.label}</span>
                {item.hint ? <small className="muted">{item.hint}</small> : null}
              </a>
            ) : (
              <button
                key={i}
                type="button"
                role="menuitem"
                className={`menu-item${item.danger ? " danger" : ""}`}
                disabled={item.disabled}
                onClick={() => {
                  close(true);
                  item.onSelect?.();
                }}
              >
                <span>{item.label}</span>
                {item.hint ? <small className="muted">{item.hint}</small> : null}
              </button>
            )
          )}
        </div>
      ) : null}
    </div>
  );
}
