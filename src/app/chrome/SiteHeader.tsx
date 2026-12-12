import type { MouseEvent } from "react";
import { Menu, type MenuHeading, type MenuItem } from "../../ui/Menu";
import { BESTIARY_PATH, ENCOUNTERS_PATH, FEATS_PATH, GEAR_PATH, MODERATION_PATH, MODULES_PATH, OWLBEAR_PATH, PREGENS_PATH } from "../paths";
import type { BuilderApp } from "../useBuilderApp";

// The site bar at the top of every page: the brand, the builder's sections, the main
// whisperspace.com pages and the account. On phones it all folds into one menu.

const plainClick = (event: MouseEvent) => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

export function SiteHeader({ app }: { app: BuilderApp }) {
  const { user, navigate, activeMenuPage, sharedNavItems, handleLogout, setAuthDialogOpen, setAuthPostLoginAction } = app;

  const sections = [
    { id: "builder", label: "Builder", href: "/" },
    { id: "characters", label: "My Characters", href: "/characters" },
    { id: "bestiary", label: "Bestiary", href: BESTIARY_PATH },
    { id: "modules", label: "Modules", href: MODULES_PATH },
    { id: "encounters", label: "Encounters", href: ENCOUNTERS_PATH },
    { id: "gear", label: "Gear", href: GEAR_PATH },
    { id: "feats", label: "Feats", href: FEATS_PATH },
    { id: "pregens", label: "Pregens", href: PREGENS_PATH },
    { id: "owlbear", label: "Play in Owlbear", href: OWLBEAR_PATH },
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
  // whisperspace.com's own pages; the builder is this site, so it's left out.
  const siteLinks: MenuItem[] = sharedNavItems.filter((item) => item.id !== "builder").map((item) => ({ label: item.label, href: item.href }));
  const accountItems: MenuItem[] = user
    ? [
        { label: "Settings", href: "/settings", current: activeMenuPage === "settings", onSelect: () => navigate("/settings") },
        ...(user.isAdmin
          ? [{ label: "Moderation", href: MODERATION_PATH, current: activeMenuPage === "moderation", onSelect: () => navigate(MODERATION_PATH) }]
          : []),
        { label: "Log out", danger: true, onSelect: () => void handleLogout() },
      ]
    : [{ label: "Log in / Sign up", onSelect: logIn }];
  const phoneItems: Array<MenuItem | MenuHeading> = [
    ...sections.map((s) => ({ label: s.label, href: s.href, current: activeMenuPage === s.id, onSelect: () => navigate(s.href) })),
    { heading: user ? `Account · ${user.email}` : "Account" },
    ...accountItems,
    { heading: "whisperspace.com" },
    ...siteLinks,
  ];

  return (
    <header className="site-bar">
      <a className="site-brand" href="https://whisperspace.com/" title="whisperspace.com">
        Whisperspace
      </a>
      <nav className="site-sections" aria-label="Builder sections">
        {sections.map((s) => (
          <a key={s.id} href={s.href} className="site-section" aria-current={activeMenuPage === s.id ? "page" : undefined} onClick={go(s.href)}>
            {s.label}
          </a>
        ))}
      </nav>
      <div className="site-bar-end">
        <Menu label="whisperspace.com ▾" buttonClassName="ghost site-bar-button" align="end" items={siteLinks} />
        {user ? (
          <Menu
            label="Account ▾"
            buttonClassName={`ghost site-bar-button${activeMenuPage === "settings" ? " current" : ""}`}
            align="end"
            items={[{ heading: user.email }, ...accountItems]}
          />
        ) : (
          <button type="button" className="ghost site-bar-button" onClick={logIn}>Log in</button>
        )}
      </div>
      <div className="site-bar-phone">
        <Menu label="☰" ariaLabel="Menu" buttonClassName="ghost site-bar-button" align="end" items={phoneItems} />
      </div>
    </header>
  );
}
