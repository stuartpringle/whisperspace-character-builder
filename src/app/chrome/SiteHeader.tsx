import type { MouseEvent } from "react";
import { Menu, type MenuItem } from "../../ui/Menu";
import { BESTIARY_PATH, CAMPAIGNS_PATH, ENCOUNTERS_PATH, FEATS_PATH, GEAR_PATH, HANDOUTS_PATH, MODERATION_PATH, ADMIN_CHARACTERS_PATH, MODULES_PATH, PLACES_PATH, PREGENS_PATH, TABLES_PATH } from "../paths";
import type { AppPage } from "../constants";
import type { BuilderApp } from "../useBuilderApp";
import { plainClick } from "../../ui/AppLink";

// The site header at the top of every page: the shared Whisperspace header (shared-ui's
// <ws-header>, loaded in index.html), whose top row is the Whisperspace sites (with Play ▾ → In
// Owlbear Rodeo, the builder's /owlbear page). Its second row is the builder's sections; the
// account sits at its end. On phones the sites and sections fold into the header's menu.
//
// Sections: Builder, My Characters, Library ▾ (the pieces a GM or player picks from: NPCs,
// encounters, roll tables, gear, feats, pregens) and Modules (which bundle those; Handouts live under it, see
// encounters/HandoutsPage.tsx). On a phone, where the sections are already a folded list, the
// Library's pages are listed in place instead of behind a second menu.


export function SiteHeader({ app }: { app: BuilderApp }) {
  const { user, navigate, activeMenuPage, handleLogout, setAuthDialogOpen, setAuthPostLoginAction } = app;

  const before = [
    { id: "builder", label: "Builder", href: "/" },
    { id: "characters", label: "My Characters", href: "/characters" },
  ];
  const library = [
    { id: "bestiary", label: "Bestiary", href: BESTIARY_PATH, hint: "NPCs and creatures" },
    { id: "encounters", label: "Encounters", href: ENCOUNTERS_PATH, hint: "Groups of NPCs, with loot and ambushes" },
    { id: "handouts", label: "Handouts", href: HANDOUTS_PATH, hint: "Letters, posters, maps and clues to show players" },
    { id: "tables", label: "Roll tables", href: TABLES_PATH, hint: "Rumours, complications, random encounters" },
    { id: "gear", label: "Gear", href: GEAR_PATH, hint: "Weapons, armour, items, loot tables" },
    { id: "feats", label: "Feats", href: FEATS_PATH, hint: "Feats, nanomancy, empathy" },
    { id: "pregens", label: "Pregens", href: PREGENS_PATH, hint: "Ready-to-play characters" },
  ];
  const after = [
    { id: "modules", label: "Modules", href: MODULES_PATH },
    { id: "places", label: "Places", href: PLACES_PATH },
    { id: "campaigns", label: "Campaigns", href: CAMPAIGNS_PATH },
  ];
  /** The section lit up for a page. */
  const current = activeMenuPage as AppPage;
  const inLibrary = library.some((s) => s.id === current);
  const sectionLink = (s: { id: string; label: string; href: string }) => (
    <a key={s.id} href={s.href} aria-current={current === s.id ? "page" : undefined} onClick={go(s.href)}>
      {s.label}
    </a>
  );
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
          ? [
              { label: "Moderation", href: MODERATION_PATH, current: activeMenuPage === "moderation", onSelect: () => navigate(MODERATION_PATH) },
              { label: "All characters", href: ADMIN_CHARACTERS_PATH, current: activeMenuPage === "adminCharacters", onSelect: () => navigate(ADMIN_CHARACTERS_PATH) },
            ]
          : []),
        { label: "Log out", danger: true, onSelect: () => void handleLogout() },
      ]
    : [];

  return (
    <ws-header sticky="" site="builder">
      <nav slot="local" aria-label="Builder">
        {before.map(sectionLink)}
        <Menu
          label={<>Library ▾</>}
          buttonClassName={`site-nav-menu${inLibrary ? " current" : ""}`}
          items={library.map((s) => ({ label: s.label, hint: s.hint, href: s.href, current: current === s.id, onSelect: () => navigate(s.href) }))}
        />
        <span className="site-nav-flat">{library.map(sectionLink)}</span>
        {after.map(sectionLink)}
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
            buttonClassName={`ws-btn site-account-button${activeMenuPage === "settings" || activeMenuPage === "moderation" || activeMenuPage === "adminCharacters" ? " current" : ""}`}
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
