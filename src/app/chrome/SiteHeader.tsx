import type { DetailedHTMLProps, HTMLAttributes, MouseEvent } from "react";
import { Menu, type MenuItem } from "../../ui/Menu";
import { BESTIARY_PATH, ENCOUNTERS_PATH, FEATS_PATH, GEAR_PATH, MODERATION_PATH, MODULES_PATH, PREGENS_PATH } from "../paths";
import type { BuilderApp } from "../useBuilderApp";

// The site header at the top of every page: the shared Whisperspace header (shared-ui's
// <ws-header>, loaded in index.html), whose top row is the Whisperspace sites (with Play ▾ → In
// Owlbear Rodeo, the builder's /owlbear page). Its second row is the builder's sections; the
// account sits at its end. On phones the sites and sections fold into the header's menu.

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      "ws-header": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { sticky?: string; site?: string };
    }
  }
}

const plainClick = (event: MouseEvent) => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

export function SiteHeader({ app }: { app: BuilderApp }) {
  const { user, navigate, activeMenuPage, handleLogout, setAuthDialogOpen, setAuthPostLoginAction } = app;

  const sections = [
    { id: "builder", label: "Builder", href: "/" },
    { id: "characters", label: "My Characters", href: "/characters" },
    { id: "bestiary", label: "Bestiary", href: BESTIARY_PATH },
    { id: "modules", label: "Modules", href: MODULES_PATH },
    { id: "encounters", label: "Encounters", href: ENCOUNTERS_PATH },
    { id: "gear", label: "Gear", href: GEAR_PATH },
    { id: "feats", label: "Feats", href: FEATS_PATH },
    { id: "pregens", label: "Pregens", href: PREGENS_PATH },
  ];
  const go = (href: string) => (event: MouseEvent) => {
    if (!plainClick(event)) return;
    event.preventDefault();
    navigate(href);
  };
  const logIn = () => {
    setAuthPostLoginAction("none");
    setAuthDialogOpen(true);
  };
  const accountName = user ? user.displayName?.trim() || user.email : "";
  const accountItems: MenuItem[] = user
    ? [
        { label: "Settings", href: "/settings", current: activeMenuPage === "settings", onSelect: () => navigate("/settings") },
        ...(user.isAdmin
          ? [{ label: "Moderation", href: MODERATION_PATH, current: activeMenuPage === "moderation", onSelect: () => navigate(MODERATION_PATH) }]
          : []),
        { label: "Log out", danger: true, onSelect: () => void handleLogout() },
      ]
    : [];

  return (
    <ws-header sticky="" site="builder">
      <nav slot="local" aria-label="Builder">
        {sections.map((s) => (
          <a key={s.id} href={s.href} aria-current={activeMenuPage === s.id ? "page" : undefined} onClick={go(s.href)}>
            {s.label}
          </a>
        ))}
      </nav>
      <div slot="actions" className="site-account">
        {user ? (
          <Menu
            label={
              <>
                <span className="site-avatar" aria-hidden="true">{accountName.slice(0, 1).toUpperCase()}</span>
                <span className="site-account-name">{accountName}</span> ▾
              </>
            }
            ariaLabel={`Account: ${accountName}`}
            buttonClassName={`ws-btn site-account-button${activeMenuPage === "settings" || activeMenuPage === "moderation" ? " current" : ""}`}
            align="end"
            items={[{ heading: user.email }, ...accountItems]}
          />
        ) : (
          <button type="button" className="ws-btn site-account-button" onClick={logIn}>Log in</button>
        )}
      </div>
    </ws-header>
  );
}
