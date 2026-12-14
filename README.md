# Whisperspace Character Builder

Web-based character builder powered by the Whisperspace rules API.

## Canonical Schema
Uses the authoritative storage schema from the SDK:
- `CharacterRecordV1` / `CharacterRecordV1Schema` (from `@whisperspace/sdk`)

## Flow

1. Origin
2. Archetype
3. Feats
4. Skills & Attributes
5. Equipment
6. Review

## Persistence

- Keeps the open character as a draft in localStorage as you edit (beside its saved copy); a reload with unsaved changes asks "Pick up where you left off?" (`app/draftResume.ts`).
- Export/Import JSON for manual backups.
- Cloud sync via `https://rules-api.whisperspace.com/character-api`.

## Build

```bash
npm install
npm run build
```

## Development

```bash
npm run dev
```

The dev server proxies `/character-api` to the live API (`vite.config.ts`, with `.env.development` pointing the app at it), so logging in, saving and the bestiary work on `http://localhost`. That is **real data**: use the test account (`.codex/test-account.env` at the workspace root, gitignored; not an admin) rather than a personal one. Set `WS_DEV_CHARACTER_API_TARGET` to proxy a local PHP API instead.

## Code Layout

- `src/App.tsx` only routes between pages.
- `src/app/useBuilderApp.tsx`: the app's core state (page, character, step, accounts, derived stats) and the object pages and steps receive as `app`. It composes domain hooks:
  - `useRulesData` (Rules API data and caches), `useCharacterList` (My Characters: list, groups, sort, visibility, duplicate), `useSave` (save, save options, conflicts, local saves), `useGear` (equipment and credits), `useNanomancy`, `useRandomCharacter`.
- `src/app/chrome/`: shared page parts used by several pages (`AppHeader`, `AccountMenu`, `AppFooter`, `AuthDialog`, `UnsavedPrompt`, `PrintPreviewModal`, `SkillRow`, `SkillPips`, `SkillIcon`).
- `src/app/pages/`: `BuilderPage` (header, step tabs), `CharactersPage`, `ViewPage`, `SettingsPage`, `BestiaryRoute`.
- `src/app/steps/`: one component per builder step (`OriginStep` … `ReviewStep`).
- `src/app/constants.ts`: steps, pages, storage keys, save-error messages.
- `src/app/chrome/SiteHeader.tsx`: the shared Whisperspace header (`<ws-header>` from shared-ui, loaded in `index.html` with `?v=` = shared-ui's version): the sites row (Play ▾ → In Owlbear Rodeo is this builder's `/owlbear`), the builder's sections as its second row, and the account menu (name + initial) or Log in at its end. The theme (Inter/Antonio, colours, the star background) comes from shared-ui's `ws-theme.css`; page headers and main cards fade up (`data-aos`). Modals sit above the header (z-index 100) and sticky panels below it (`--ws-header-h`). The builder leaves the header's shared `account` button off and keeps its own menu; other sites' "Log in" arrives as `/?login=1&return=<page>` (`src/app/loginReturn.ts`: only https whisperspace.com pages), which opens the login dialog and goes back once signed in (or closed); the parameters stay in the address while the dialog is open so "Continue with Google" comes back to them. Cards keep `corner-shape: bevel` (angled in Chromium, rounded elsewhere) rather than clip-path, which would cut off menus and pickers that open past a card's edge.
- `src/model/`: character shape, skills and rank caps, nanomancy data, gear catalog types, labels, random names, rules tables.
- `src/platform/`: character API (`characterApi.ts`) and derived stats (`derive.ts`).
- `src/ui/`: shared components (`Modal`, `GameplayEffectEditor`, `leaveGuard`, `SaveBar` + `countChanges`, dice).
  - Saving convention: a page that edits something uses the save bar (`SaveBar`: "N unsaved changes · Discard · Save changes", floating at the bottom while there are any; it guards leaving, unless the changes are kept elsewhere like the builder's draft), counted with `countChanges` (one per field, one per row added/removed/changed, one for a reorder). Not autosave, not a Save button in the header. Actions with consequences of their own (share, publish, make public) stay separate buttons. Dialogs keep their own Save and use `useGuardedClose`.

## Codex MCP Prerequisites

Codex MCP servers are machine-level runtime config (`~/.codex`), not repo files.

Required MCPs for this repo:
- `playwright`

One-time install:
```bash
codex mcp add playwright -- npx -y @playwright/mcp@latest
```

Optional (recommended when debugging Character API/DB state):
- `database-explorer` (MySQL MCP)

Important gotcha:
- `@berthojoris/mcp-mysql-server` requires a MySQL connection URL as its first argument. If omitted, MCP startup fails during initialize handshake.

Example install:
```bash
codex mcp add database-explorer -- bash -lc 'set -euo pipefail; if [ -f /hdd/sites/stuartpringle/whisperspace-rules-api/.env ]; then set -a; . /hdd/sites/stuartpringle/whisperspace-rules-api/.env; set +a; elif [ -f /hdd/sites/stuartpringle/whisperspace/.env ]; then set -a; . /hdd/sites/stuartpringle/whisperspace/.env; set +a; else echo "No Whisperspace .env found" >&2; exit 1; fi; MYSQL_URL="mysql://${DB_USERNAME}:${DB_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_DATABASE}"; npx -y @berthojoris/mcp-mysql-server "$MYSQL_URL" "list,read,utility"'
```

Verify:
```bash
codex mcp list
codex mcp get playwright --json
codex mcp get database-explorer --json
```

Project check:
```bash
bash scripts/check-mcp.sh
```

## Hosting
- Target: `https://builder.whisperspace.com/`
- Build output: `dist/`
- Deploy model: build from this project directory and serve the `dist/` folder directly. Apache serves `dist/` live, so `npm run build` deploys; build elsewhere (`--outDir`) for local testing.

## Bestiary

`/bestiary` (code in `src/bestiary/`) lists and edits NPC stat blocks through the character API's `/npcs` endpoints (sdk platform client `listNpcs`/`createNpc`/...):

- List: scopes Official + mine (default), Official, Community (public), Mine, Everything (admins); filters by type, tier, Whisper-Touched and name/faction.
- `/bestiary/:id` shows the stat block; owners can edit/delete, anyone logged in can copy an NPC into their own list.
- `/bestiary/new` and `/bestiary/:id/edit`: step-by-step editor (Basics, Competencies, Attacks & Armour, Specials & Tactics, Images & Save) with a live stat block and the sdk validator's errors (block saving) and guideline warnings (don't).
- Pick-lists (Specials, Tactics, manifestations) come from the published rules chapter via `extractNpcRuleTables`; weapons/armour from the builder's gear data, referenced by `gearId`.
- Portrait/token uploads are available once the NPC is saved. Admins (session `user.isAdmin`) can set visibility to Official.

## Owlbear Rodeo

- `/owlbear` (`app/pages/OwlbearPage.tsx`, header "Play in Owlbear", and "Play it in Owlbear" after a save): adding the extension (manifest URL with Copy), Dice+, bringing a character in, what GMs use.
- `/connect?code=…` (`app/pages/ConnectPage.tsx`): confirms Owlbear's Sign in (the session link, rules-api `session-link.php`): log in if needed (you stay on the page; Google sign-in returns here too), check the code, Connect.

## Gear and Feats

Both pages are one catalog page (`src/catalog/CatalogPage.tsx`, configured by `gear/GearPage.tsx` and `feats/FeatsPage.tsx`; kinds in `gear/gearKinds.ts`, `feats/featKinds.ts`). `/feats` ("Feats & abilities") has three tabs: the rules' feats plus homebrew feats (`/feats/<id>`, `bareFirstKind` keeps those links), nanomantic effects (`/feats/nanomantic-effects/<id>`) and empathic abilities (`/feats/empathic-abilities/<id>`), each with homebrew. A homebrew feat named "Empath: <Path>" is a homebrew Empath path (the ability editor's Path choices include them). The Feats step's picker offers your homebrew feats in a group of their own, effects included. The Nanomancy step's Add effect offers homebrew effects (kept on the character as copies in `nanomancy.customEffects`, counted toward known effects); the Empathy step lists official abilities per path automatically and lets you add homebrew abilities per path (copies in `empathy.abilities`; abilities whose path feat was removed show under "Without their path").

`/pregens` (`src/pregens/PregensPage.tsx`) is the same catalog page for pregens: homebrew kind `pregen` holding a character snapshot (`entry.character`, checked against the character schema by the API; the owner's groups/tags are left out). Official pregens come first and say "Official"; the source filter is one-click chips (All / Official / Mine / Community / In my lists). "Use this pregen" (`app.startFromPregen`) opens a copy with a new id in the builder at Review; "+ Share a pregen" or My Characters → ⋯ → "Share as pregen…" (`/pregens?share=<characterId>`) opens the editor with a saved character picked (`catalog/PregenCharacterField.tsx`; editing keeps the snapshot until another is picked). Admins get an "Official" checkbox in the homebrew editor (any kind).

Loot tables are the Gear page's last tab (`/gear/loot-tables`; homebrew kind `loottable`, sdk `lootTable.ts`): weighted rows of official gear (weapon/armour by id, gear by name, as the OBR loot model names them), homebrew gear (carried whole) or credits, rolled `rolls` times. The editor's rows (`catalog/LootRowsField.tsx`, choices from `catalog/lootTableItems.ts`) show each row's chance; the detail lists chance and contents per row; **Roll** shows a result. The GM's Random loot in Owlbear rolls them too.

Encounters (`/encounters`, `src/encounters/EncountersPage.tsx`; homebrew kind `encounter`, sdk `encounter.ts`): groups of NPCs (picked from your NPCs, the official ones, and NPCs in your lists and lists you follow; each stores a snapshot of the record so a shared encounter works without access to the NPC), how many, hidden or not, plus an optional loot table (copied in) and ambush preset (`catalog/EncounterField.tsx`). The GM runs them from Owlbear's Bestiary tab.

Handouts (`/encounters/handouts`, homebrew kind `handout`, sdk `handout.ts`): formatted text (up to 8000 characters; a Markdown subset from sdk `handoutText.ts`: # headings, **bold**, *italic*, ~~struck~~, ||redacted||, lists, quotes, dividers; toolbar and live preview in `catalog/HandoutTextField.tsx`, rendered by `catalog/HandoutText.tsx`, never as HTML) in one of six fonts (plain, typewriter, handwritten, print, terminal, display; bundled @fontsource files) and/or a picture uploaded with `catalog/ImageField.tsx` (`POST /homebrew/media`, stored with the NPC media). The GM shows them to players from Owlbear's Bestiary → Handouts….

Unsaved work in dialogs: `ui/useGuardedClose.ts` asks before the homebrew editor or the AI generate dialog closes (Escape, a click outside, Cancel) on unsaved work.

Bestiary → select NPCs → More → Make an encounter: one of each (their stat blocks now, from the version you see) as a new private encounter, opened to tune. Encounters keep the loot table they carry by its homebrew id (`loot.sourceId`; older ones by name) and offer Refresh when that table or an NPC in it changed since it was added.

Modules (`/modules`, `src/modules/`): adventures and campaigns. A module is one of your lists with a cover, blurb, tier and player ranges and sections (acts or scenes with GM notes, each using some of the list's NPCs and homebrew), published in versions (rules-api `modules.php`). `ModulesPage` lists yours and the ones you follow (make one from a list, or a new one); `ModuleEditor` edits yours on one page with the save bar (name, details, sections and what's in it wait as unsaved changes; Discard puts them back): rename in place, Share publicly…/Make private (`bestiary/shareList.tsx`, shared with the Bestiary), a bar with what's changed since the latest version (`getUnpublishedModuleChanges`) and the private items a version would leave out (Make them public), sections you drag to reorder and drag items between, and per section + Add… (`AddContentDialog`: tick existing NPCs and homebrew, or make a new encounter/handout/loot table/pregen in place (made at once; its place in the module waits for Save) with the shared `HomebrewEditor` setup `catalog/useCatalogData.ts`; + NPC (saves pending changes first, asking) opens `/bestiary/new?module=&section=`, which puts the saved NPC in that section and comes back; `addToModuleSection` in `moduleMembers.ts`); Publish vN… saves unsaved changes first (and says so) and shows the changes; `ModuleView` shows someone else's: Follow, the version you're on, "Version X is out" with What changed (new / changed / removed, and which of your own versions the author changed) and Update, or Use this version for an older one. Following a module elsewhere (Bestiary → Find lists marks modules) works the same; Make my version copies an entry as your module version has it.

"My version": on any catalog page, someone else's entry offers **Make my version** (a copy remembering its source). Your version replaces the original wherever you'd see it (sdk `withMyVersions`: it takes over the original's list memberships and is labelled "My version (of …)"), marked "original updated since" when its author changed it after yours was made, and **Discard my version** (back to the live original, updates included). No "reset": it would freeze a copy of today's original and miss later fixes. Owlbear's homebrew store applies the same rule.


`/gear` (code in `src/gear/`) browses every official weapon, armour piece, item, cyberware, narcotic and piece of hacking gear from the rules data, merged with homebrew from the character API's `/homebrew` (`model/homebrew.ts` merges entries into `GearData` with an `hb-<id>` id and a `homebrew` mark):
- Tabs per kind, search, a source filter (Official / My homebrew / Community / In my lists), a class/tier/type filter, sortable columns; rows open to keyword rules text, notes and actions; `/gear/<kind>/<id>` links to one entry. Official entries link to the rules site (`?search=<name>#<section>`).
- `+ New homebrew` / Edit open `HomebrewEditor` (fields per kind in `homebrewForm.ts`, official stat ranges as hints, balance hints from `balance.ts` (values outside the official range flagged; the three official entries nearest in cost side by side; a warning when it beats an official entry on every stat for no more credits, a note when an official one outclasses it; weapons compare within their class; advice only), a keyword check, gameplay effects, Share). Official entries offer "Make a homebrew version"; others' shared entries "Copy to my homebrew".
- Homebrew entries: "Add to list…" (the bestiary's list picker, `ListTarget` NPC or homebrew), "Used by N", Report (admins: Hide from community). A list's gear and feats show under its NPCs in the bestiary (`bestiary/ListHomebrew.tsx`); entry links come from `catalog/catalogLinks.ts`.
- `app/useHomebrew` loads official + your homebrew + what's in your own and followed lists (refreshes when the tab is shown again); the Equipment shop and Feats step use it (tagged rows, "in <list>").
- `/moderation` (admins, Account menu): reported entries with hide / restore / make official / dismiss. Gear repair, random characters and NPC gear stay official-only.

## Notes

- Uses `/sdk` for API access.
- ECO-005 migration: auth session, auth POST flows (signup/login/logout/password request/reset), character list/detail, and character save/delete now route through the shared SDK platform client, with the builder adapter layer reserved for input sanitization and schema validation before persistence.

## Design Goals & Status

- [done] Skills are loaded from the Rules API and validated with calc endpoints.
- [done] Gear catalog (items, cyberware, narcotics, hacker gear) loaded from the Rules API.
- [done] Weapons and armour catalogs loaded from the Rules API.
- [done] Equipment step shops from searchable catalog lists (`ui/CatalogBrowser`): one Buy/Add click per item, details on click, Buy is the default mode; catalog search no longer hides owned gear.
- [done] Skills: + / - disabled at the point budget and rank limits; the budget panel stays in view; step tabs show a "!" badge while a step has problems (skills over budget).
- [done] My Characters: group dropdown on each row (keyboard/touch alternative to dragging), Duplicate action, labelled values on narrow screens, correct empty-list message.
- [done] Derived stats displayed in Review (Attributes, CUF, Speed, Carrying Capacity).
- [done] Wounds and Stress displayed in Review.
- [done] Move derived stats off the Attributes step and into Review.
- [done] Save flow centered on Review with a dedicated Save dialog.
- [done] Account-based cloud saves with login/signup/session persistence and polished auth/save dialog copy.
- [done] Save permissions copy clarified: `private` (just you) vs `public` (anyone).
- [done] Post-save redirect to a character view page (shareable URL).
- [done] Cache Rules API data locally with fallback messaging when offline.
- [done] Display Rules API version and cache timestamp in the footer.
- [done] Background/motivation pick + roll wired to Rules API tables.
- [done] Login/signup modal copy and layout polish (readable errors, reset flow toggle, permission guidance).
- [done] Save modal closes on outside click and now uses staged save/auth dialogs.
- [done] Visual refresh aligned to `whisperspace.com` contact/footer direction (dark slate + blue accents, starfield treatment on key panels, newsletter-style modal feel).
- [done] Save UX split into staged dialogs: Save menu, auth modal, and save-options modal by target (`cloud` vs `localStorage`).
- [done] Save options are conditional: `New copy` only appears when an existing record exists for that save target.
- [done] Reset flow now confirms and restores last saved local/cloud copy when available, else resets to blank.
- [done] Skills UX refresh: grouped/collapsible trees, search-by-name, inline tooltips, +/- controls, compact rank input, and no slug display.
- [done] Skills section headers now use inline SVG icons per attribute/focus domain.
- [done] Learning Focus skills no longer show attribute labels; they are grouped by focus domain.
- [done] Current tab persists across refresh; Back/Next controls moved next to step tabs.
- [done] Previous/Next controls now render inside the main content card container.
- [done] Header account area now uses a username-triggered dropdown (Settings, Log out) with active-page highlighting and inline Builder submenu actions (`Save`, `Import`, `Reset`).
- [done] Character List page supports search, sortable columns, slot-capacity display, name-as-view-link, copy-link/edit actions, and right-aligned numeric columns.
- [done] Character List sort headers now show direction indicators (ascending/descending).
- [done] Edit/Add from Character List now checks for unsaved builder changes and prompts save-or-discard.
- [done] New cloud/local copy saves are blocked when character limit is reached.
- [done] Empty character slots are hidden while search filtering is active.
- [done] Settings page now includes account summary plus saved preferences (default visibility, default landing page).
- [done] Header/footer layout now uses shared render templates for consistent structure across builder/view/characters/settings pages.
- [done] Non-builder pages no longer render a separate Back-to-builder button; global nav handles page switching consistently.
- [done] Character builder now uses the same favicon assets as `whisperspace.com`.
- [done] Account menu hit-area was expanded/tuned for reliable hover/click interaction.
- [prototype] Added `augmented-ui` treatment to cards, step tabs, modal cards, gear cards, and primary buttons using the current Whisperspace palette.
- [done] OAuth/session reliability fix: stale cached `null` sessions no longer block fresh server session checks after redirect.
- [done] Auth guard now redirects logged-out users from protected pages (`/characters`, `/settings`) back to builder.
- [done] Logout from protected pages now returns to builder immediately.
- [prototype] Strengthened augmented-ui visual intensity (larger cuts + brighter border accents) for clearer evaluation.
- [done] Gear item and weapon cards now support drag-and-drop reordering.
- [done] Gear layout now prioritizes `Weapons` and `Armour` above `Items`, with clearer section grouping.
- [done] Weapons and items now render as collapsed-by-default rows with click-to-expand details.
- [done] Item and weapon rows now include explicit drag handles for reorder, plus inline qty/ammo controls.
- [done] Gear catalog search now includes matching owned items as quick-add options.
- [done] Added gameplay-effect editing UI for items, weapons, and armour (category + target + +/- amount + removable tags).
- [done] Cut-corner components now share a consistent `25px` top/bottom padding treatment.
- [done] Remove buttons now use a stronger hover state for clearer destructive affordance.
- [done] Gear row headers now label collapsed weapon/item columns for readability.
- [done] Reload control now uses an icon button with hover tooltip.
- [done] Gear search now filters both catalog options and currently equipped inventory/weapon rows. (Replaced 2026-12-05: catalog lists below.)
- [done] Gameplay effect editor now auto-collapses after adding a new effect.
- [done] Drag/reorder handlers now set HTML5 `dataTransfer` payloads for better browser compatibility.
- [done] Builder flow now follows character-creation order: `Origin -> Archetype -> Feats -> Skills -> Attributes -> Equipment -> Review`.
- [done] `Skills` and `Attributes` are now merged into a single `Skills & Attributes` step, with derived attributes shown at the top.
- [done] `Skills & Attributes` now has explicit section headers and card-based metric display for Physique/Reflex/Social/Mental plus Cool Under Fire/Speed/Carrying Capacity.
- [done] Attribute metric cards are now centered and use subtle hover lighting; skill rows also use a subtle hover highlight.
- [done] Skill tooltip resolution now uses Rules API `skill_tooltips.json` label matching (case-insensitive/id fallback) and only shows info icons when text exists.
- [done] Background authoring/picker moved from `Archetype` to `Origin`; `Archetype` currently displays Rules API narrative intro text.
- [done] Rules narrative extraction now reads direct `text` nodes in `rules.json` (not only paragraph-child structures), improving concept/archetype/credits copy rendering reliability.
- [done] Tooltips are now loaded independently of skills data and cached separately; missing tooltip payloads no longer block skills loading.
- [done] Drag handles now use dedicated draggable elements with explicit HTML5 transfer payload + drop parsing fallback for improved cross-browser reorder behavior.
- [done] Review page UI refresh: hero header, compact stat pills, carded content sections (Attributes/Skills/Equipment/Health), cleaner list styling, and integrated notes card for better visual consistency.
- [done] Calc compatibility hardening: derive/validate requests now include full equipment payloads (`weapons`, `armour`, `items`, `feats`) plus normalized `gameplayEffects` to align with current Rules API calc contracts.
- [done] Derive response handling now accepts either top-level attribute fields or nested `attributes` payloads and supports `cuf`/`coolUnderFire` and `carryingCapacity` response variants.
- [done] Gameplay-effects calc alignment now uses a normalized top-level `gameplayEffects` list for derive/validate calls, while per-entity payload objects are sent without embedded `gameplayEffects` to prevent double-application.
- [done] Tooltip lookup now supports current Rules API ID-based maps (`skillsById` / `skills`) as well as label-based compatibility maps.
- [done] Removed the temporary in-app Calc Debug Panel from the user-facing Skills & Attributes UI now that gameplay-effects deployment is stable.
- [done] Skill rank inputs now show gameplay-adjusted effective ranks (clamped to max rank 5), while editing still updates underlying base invested ranks.
- [done] Gameplay-effect editors for weapons, armour, and items now include `Cancel` actions next to `Add`.
- [done] Cloud save compatibility fix: persistence payloads now strip transient `gameplayEffects` fields to satisfy current character schema validation; gameplay tags are rehydrated into the active editor state after save.
- [done] Save-options checkbox copy updated to `Save as new character` (removed inline tooltip glyph).
- [done] Builder step persistence now restores the `Review` tab on refresh (no forced fallback to `Origin`).
- [done] Review-step navigation now swaps `Next` for `Save` and opens the save flow directly.
- [done] Weapon/item drag-to-reorder now works by click-and-hold on the row/card area (not only a drag-handle icon).
- [done] Skills now show rank pips (0-5) beside rank controls as a visual rank indicator.
- [done] Origin Motivation/Background pickers now default to the current sheet-selected values when available.
- [done] Weapon ammo edits are capped to catalog max ammo values; top-row +/- controls also enforce the max cap.
- [done] Melee weapons without explicit ammo now show `-` ammo, hide top-row reload/decrement controls, and disable ammo editing.
- [done] Drag-and-drop polish now adds drag/hover card states and live list reflow while dragging over targets.
- [done] Drag-and-drop flicker reduction: live reordering on hover is now rate-limited and deduped per target index to avoid rapid jitter.
- [done] Builder right-column account menu now includes `Save`, `Import`, and `Reset`; menu frame border was removed.
- [done] Account label now shows full user email.
- [done] Builder header is the shared `<ws-header>` (shared-ui, 2026-12-13); the older `main-menu.v1.json` nav fetch is gone.
- [done] Derive calls are now de-duplicated by request signature and in-flight gated to avoid repeat calc polling / rate-limit loops.
- [done] Derive trigger matrix now runs on: entering `Skills & Attributes` / `Review`, skill-rank changes, gameplay-effect field changes (weapons/items/armour/feats), and save actions.
- [done] Added `429` handling with cooldown backoff (15s) plus visible debug error messaging to avoid repeated rate-limit hammering.
- [done] Origin step now displays concept and starting-credits guidance text sourced dynamically from `rules.json`.
- [done] Origin step now includes starting credits generation (`1d12 * 50 + 800`) and manual credit override.
- [done] Equipment summary now shows current `Credits` balance instead of total item cost.
- [done] Adding an inventory entry now merges into quantity when an equivalent gear record already exists.
- [done] Armour now supports carried sets via `armours[]` with a single equipped selector via `equippedArmourId`.
- [done] Added a modular dice-roller service (`src/ui/dice.ts`) with pluggable providers and a default CSS 3D animation provider; Origin roll actions now use this contract.
- [done] Armour management now uses carried-armour cards with equip actions and equipped highlighting; `Equip Armour` action is now `Add Armour`.
- [done] Armour now follows the same row/card interaction model as weapons/items: click row to expand/edit details, while `Equip` is the only action that changes equipped armour.
- [done] Armour row `Equip` / `Remove` action buttons now use standard button padding/height for visual consistency with other controls.
- [done] Buying the same armour again now creates a new carried armour instance (no merge/quantity behavior), preserving independent durability tracking per armour piece.
- [done] Skills budget controls now group `Remaining`, editable `Total`, and an `Add` increment field/action.
- [done] Credits controls now support amount-based `Add`/`Remove`, plus equipment acquisition modes: `Buy` (enforces credits and auto-deducts costs) or `Acquire` (no cost checks).
- [done] Credits adjustment controls moved into a dedicated modal (`Add/Remove`) opened beside the credits display in Equipment; modal uses vertical/grid layout with current balance, amount input, and Add/Remove actions.
- [done] In `Buy` mode, item quantity controls become buy/sell actions (`+` buys one with credit checks, `-` sells one), and gear remove actions become sell actions that credit back item/weapon/armour value.
- [done] Equipment add buttons now switch labels in `Buy` mode (`Buy Weapon/Armour/Gear (<cost> credits)`) and disable when credits are insufficient; `Acquire` mode keeps standard `Add` labels and the mode selector now uses a switch-style toggle.
- [done] Equipment add rows now include `Preview` actions for weapon/armour/gear catalogs, opening a modal with full selected-entry details before buy/add.
- [done] Preview modal now hides internal IDs, maps weapon `skillId` to `Skill Used` with pretty skill labels, title-cases field labels, and renders detail fields in two columns beneath Name on larger screens.
- [planned] Expand the character view page to show full derived stats, wounds/stress, and gear totals.
- [planned] Add a cache refresh control for rules data.

- [done] Builder header now shows larger horizontal `Save`/`Import`/`Reset` actions directly under the `Character Builder` title; account dropdown now holds `My Characters`, `Settings`, and `Log out`, while buy/sell labels are simplified (`Buy (...)`, `Sell (...)`).

- [done] Gear card hover highlight now applies to both collapsed and expanded cards (weapon/item/armour), and the temporary `.equipped-row` row-only highlight class has been removed.
- [done] Cloud save visibility now defaults per-character to the last chosen value for that character (when available), instead of always using global default visibility.
- [done] Character list/fetch calls now force cookie-session auth (`credentials: include`) to prevent cross-account list leakage from stale API-key auth contexts.
- [done] Auth/session isolation hardening: session cache is now always server-validated before trust, character list state is cleared immediately on user-ID changes, and in-flight character-list responses are ignored if account context changes mid-request (prevents cross-account stale character visibility).
- [done] Added first-class `Nanomancy` builder step (unlocked by `Nanomancy` feat) with primary-field selection, known-effects tracking, preferred ND planning value, and a rules-driven check simulator (DC/range attenuation/stress cost/off-field penalty die/PTSD warning).
- [done] Nanomancy step now mirrors OBR card workflow: `Current ND`, `Nanomantic Effects Known` cap, `Add Effect` modal (full effect description), per-effect cards with `Use`/`Remove`, per-effect range/actions/counter controls, and shared bonus/penalty dice application.
- [done] Nanomancy effect cards now support collapsed top rows with icon-only `Use` actions, calculated DC/range summary (`DC <number>`, `<range>`), per-effect target tokens with `Untarget` + token-name display, and a dedicated `Use <Effect>` modal that resolves effect text to live numeric values plus roll/range context lines.
- [done] Added canonical character-record `nanomancy` payload support (`primaryField`, `knownEffects[]`, `preferredND`) so cloud saves no longer require metadata hacks.

- [done] Character list now includes `Delete` actions, `Copy Link` click feedback (`Copied` tooltip), and auth modal Enter-to-login behavior on the password field; auth now returns to Save only when login was initiated from Save flow.
- [done] Character list organizational UX now uses `Groups`: add groups once in a shared toolbar, filter by `All Groups` + group values, and drag/drop character rows into group columns to assign membership (drop into `Ungrouped` to clear all groups).
- [done] Character list rows are now rendered in grouped sections with per-group headers inside the main list; each section is a drop target for assigning/unassigning group membership by drag/drop.
- [done] Character groups now support safe removal from section headers (confirmation modal); removing a group unassigns affected characters to `Ungrouped`, and `Ungrouped` is fixed as the final non-removable section with shared drop-help text shown once below all groups.
- [done] Character list view toggle now supports `View All` (flat sortable table) and `View Grouped`; when no custom groups exist, the UI defaults to flat view automatically, hides the toggle, and suppresses per-row group labels.
- [done] Adding a new group from the `Groups` modal now auto-switches `/characters` into grouped display mode.
- [done] `/characters` list-view state is now URL-shareable: `View All` sets `?grouped=false`, while `View Grouped` removes that query param.
- [done] Added `Random Character Wizard` flow in builder header (`Random`): choose skill-point budget + learning focus and generate a full draft sheet with weighted skill allocation (focus-biased, especially `combat`) plus generated origin/profile defaults.
- [done] Random wizard allocation fix: skill-point spending now uses strict budget accounting (no overspend), and inherent skill weighting now follows focus archetypes (e.g., combat => PHYS/REF bias, education => MENT bias).
- [done] Group management moved into a dedicated `Groups` modal: toolbar now uses a single `Groups` button, group filter is hidden when no groups exist, modal rows show character counts + remove actions, and group display order is drag-drop rearrangeable.
- [done] `/characters` polish pass: primary CTA label is now `New Character`, the account submenu stays expanded with correct active highlighting on submenu routes (`/characters`, `/settings`), and character rows now use the same hover highlight treatment as other equipment/list rows.
- [done] Non-builder headers now label the builder return action as `Continue Building`; default landing preference fallback is now `My Characters`; and Skills now include an `Add / Remove` modal (mirroring credits adjustments) with guardrails that block removing points already spent and show an inline warning.
- [done] Skills layout polish: removed the large direct `Total` points input, added a `Skill Points` heading for the budget block, and moved `Learning Focus` to sit just below the skill-points section.
- [done] Header account navigation now renders as a single inline menu tree: the user submenu items are part of the same menu stack with visual indentation (instead of a floating dropdown), and the account menu block is positioned slightly higher in the header for better alignment.
- [done] Header account navigation simplified again: removed the separate user-name trigger row and now renders `My Characters` / `Settings` / `Log out` directly as indented entries in the normal menu list under `Continue Building`.
- [done] Header account navigation now uses fully normal (non-indented) menu entries for `Continue Building`, `My Characters`, `Settings`, and `Log out`; `Log out` is styled with a softer danger variant to stand out from standard nav actions.
- [done] Header `Log out` now reuses the same `ghost danger` visual style as inventory/remove actions for consistent destructive-action styling across the app.
- [done] Equipment catalog selectors now always include costs in option labels (`Name (<cost> credits)`) for weapons, armour, and items across both `Buy` and `Acquire` modes; `Buy` action buttons were simplified to `Buy Weapon`, `Buy Armour`, and `Buy Gear` (no inline cost suffix).
- [done] Origin name field now includes a `Generate` action that creates sci-fi style names (built-in generator), enabling quick character naming without leaving the builder.
- [done] Review tab polish pass: added richer hero metadata tags, expanded summary pills (including skill-point spent/remaining), equipped-armour-aware loadout listing, and subtle review-card hover polish.
- [done] Landing-page behavior now applies only immediately after successful login (not on refresh or deep-link page loads), and dice-roll UI now stays visible until manually closed so Motivation/Background/credits rolls are reliably visible.
- [done] Fixed dice modal mount scope: roll dialogs now render from the main builder view (not only `/characters`), so `Roll Motivation` / `Roll Background` always show the die animation and result modal in Origin.
- [done] Dice UX changed from modal to in-page overlay: a 3D die now pops from bottom-left and travels across the screen during rolls, while a bottom-right result toast displays `Rolled <notation>: <result>` with contextual detail (for example credits or selected motivation/background) before auto-dismissing.
- [done] Dice overlay polish: stronger toast pop-in animation, +1s linger for both die/toast, die-type-aware visuals (`d10`/`d12`), randomized launch direction/force/start face, and delayed number reveal so roll values appear only after the die settles.
- [done] Replaced prior `d10`/`d12` ring-style approximations with face-shape-driven polyhedron visuals in the roll overlay: `d10` now uses kite-faced two-ring construction and `d12` uses pentagonal-face multi-band construction, with face values revealed only after settle.
- [done] Roll-face readability/alignment pass: die face numbers now remain visible while rolling, and d10/d12 face transform geometry was tightened (including d12 top/upper/lower/bottom orientation) to improve apparent edge contact and reduce face misalignment.
- [done] Dice UI rollback: removed on-screen dice animation/toast system and returned Origin roll actions (`Starting Money`, `Background`, `Motivation`) to pure random-number resolution while keeping the modular dice service abstraction (`src/ui/dice.ts` + `ModularDiceRoller`) wired for future visual dice module reintroduction.
- [done] Origin layout tweak: moved the `Credits` field to sit directly above `Generate Starting Money` for clearer flow.
- [done] Character View buildout started: `/character/:id` now uses a richer structured summary (hero metadata, key metric pills, and carded sections for Attributes, Skills, Equipment, Health, Background, and Notes) instead of a minimal plain list.
- [done] Character View header now uses the character name as page title with learning focus, updated timestamp, and motivation surfaced directly under it.
- [done] Character View metrics now use `Cool Under Fire` label and replace `Armours` count with `Protection` (currently equipped armour protection, or `0` when equipped armour durability is depleted).
- [done] Weapons now support explicit equip/unequip actions in Equipment: maximum 2 equipped at once, two-handed weapons are exclusive, and equip attempts enforce `Req` attribute minimums with clear user-facing failure messages.
- [done] Weapon row action controls (`Equip`/`Unequip`/`Remove`) now use the same padded action-button treatment as armour row controls for consistent touch/click affordance.
- [done] Header layout alignment pass: desktop header now keeps the account/menu block pinned to the right (including Character View pages), with responsive wrap fallback preserved for narrower screens.
- [done] Removed `CUF Loss` from both Character View and Builder Review Health cards to reduce low-value stat noise.

- [done] On logout/session expiry during builder editing, cloud-only drafts are now cleared from editor view; builder restores only explicitly user-saved local copies (if present), otherwise resets to a blank sheet.
- [done] Auth dialog login feedback now maps API `invalid_credentials` to user-facing copy: `Username or Password incorrect`.
- [done] Logging out from `/character/:id` now redirects to the main builder page (`/`) instead of leaving users on the character-view route.
- [done] `My Characters` rows now include a direct `Public`/`Private` visibility toggle beside `Copy Link`; `Private` is the default/off state and updates are persisted via the character API.
- [done] Protected-route refresh behavior fixed: `/characters` and `/settings` no longer bounce to builder during initial session restore; redirects now wait until auth-session check completes.
- [done] Character visibility control on `My Characters` now uses a real switch toggle (matching Acquire/Buy control language) with state label (`Private`/`Public`), and visibility updates bypass optimistic-lock headers to avoid CORS preflight rejection on `If-Unmodified-Since`.
- [done] `My Characters` row action order updated so the visibility switch is positioned immediately left of `Copy Link`.
- [done] On character view pages (`/character/:id`) for owned characters, the header action now switches from `Continue Building` to `Edit` and opens that exact character in builder edit mode.
- [done] Rules API auth outage hotfix (2026-03-02): `character-api` env loading now supports both legacy (`/hdd/sites/stuartpringle/whisperspace/.env`) and current rules-api `.env` paths; the prior hardcoded path regression caused `GET /character-api/auth/session` and OAuth routes to throw 500 before route handling.
- [done] Rules API OAuth callback compatibility fix (2026-03-02): character auth now supports legacy Laravel `users` table schemas (`id` bigint + `password`) so Google login callbacks no longer fail on UUID/password_hash-only assumptions.
- [done] OBR export CSRF compatibility fix (2026-03-02): character-api session/CSRF cookies now use `SameSite=None` + `Secure` to support embedded OBR export requests with `credentials: include`.
- [done] Modal dismissal safety fix: backdrop-close now requires pointer down and pointer up both on the backdrop, preventing accidental close when dragging out from inside modal content.

## Integration Quick Reference
- Public app URL: `https://builder.whisperspace.com/`
- Character view URL pattern: `https://builder.whisperspace.com/character/:id`
- Rules API base (default): `https://rules-api.whisperspace.com/rules-api/latest`
- Calc API base (default): `https://rules-api.whisperspace.com/rules-api/calc`
- Character API base (default): `https://rules-api.whisperspace.com/character-api`

## Environment Variables
- `VITE_RULES_API_BASE` (override rules JSON base URL)
- `VITE_CALC_API_BASE` (override calc endpoint base URL)
- `VITE_CHARACTER_API_BASE` (override character/auth API base URL)

## API/Schema Contracts
- Canonical character schema is from `@whisperspace/sdk` (`CharacterRecordV1`).
- Nanomancy schema contract (optional): `nanomancy.primaryField` (`burner|physic|kinetic`), `nanomancy.knownEffects` (`string[]`), `nanomancy.preferredND` (`number`).
- Client-side validation runs before save via `validateCharacterRecordV1`.
- Save visibility values sent to character API: `private` or `public`.

## Auth Expectations
- Browser-session auth uses cookies (`credentials: include` on auth/character endpoints).
- Google OAuth requires `WS_OAUTH_GOOGLE_CLIENT_ID`, `WS_OAUTH_GOOGLE_CLIENT_SECRET`, and `WS_OAUTH_GOOGLE_REDIRECT_URI` in a loaded server `.env`; if unset, `GET /character-api/auth/oauth/google` now returns JSON `{ "error": "oauth_unconfigured" }` instead of a generic 500.
- `GET /character-api/auth/session` returns both user session and CSRF material:
  - unauthenticated: `{ "user": null, "csrfToken": "<token>" }`
  - authenticated: `{ "user": { "id": "<uuid>", "email": "<email>" }, "csrfToken": "<token>" }`
- `GET /character-api/auth/csrf` returns `{ "csrfToken": "<token>", "authenticated": <boolean> }` for clients that need an explicit CSRF bootstrap endpoint.
- State-changing character API calls must send `X-CSRF-Token` that matches the current `ws_csrf` token.
- CSRF token is read from `ws_csrf` cookie and sent as `X-CSRF-Token` on sensitive requests.
- All character-API calls (accounts and characters) go through `src/platform/characterApi.ts`, one SDK client; the bestiary reuses its CSRF helper.
- Shared UI pieces live in `src/ui/`: `Modal` (Escape closes, focus moves in and back, Tab stays inside), `GameplayEffectEditor` (effect chips + editor for weapons, armour and items), `leaveGuard` (unsaved-changes guard).
- OAuth entrypoint used by UI: `${VITE_CHARACTER_API_BASE}/auth/oauth/google`.
- If unauthenticated users click `Save`, the auth modal opens first, then returns to save options/menu after successful login/signup.
- Save: the header `Save` button (and `Save` on the last step) saves to the account in one click with the character's remembered visibility and stays on the page (status line links to the sheet). Logged out, it opens the save menu instead.
- `Save options…` opens the menu (`Save`, `Save (LocalStorage)`, `Export (JSON)`, PDF), whose per-target options modal offers visibility and "Save as new character".
- The builder step is in the URL (`/?step=equipment`); moving between steps adds history entries, so Back returns to the previous step.
- Feats: the Feats step lists the feats from the rules (`archetypes-and-feats` table, parsed in `src/model/rulesTables.ts`) plus custom entry. The Archetype step is intentionally blank until archetypes are written.
- Saving: the save bar (no header Save, no Save at the end of the steps; Review ends with View character sheet once it's saved to your account). Changes count one per field, skill rank, Nanomantic Effect known and feat/weapon/armour/item/ability (`sheetChangeFields` in `app/constants.ts`; not the timestamps or derived attributes and Cool Under Fire). Save changes saves to your account when logged in, else opens the save choices (this device, or log in); Save options… (More ▾) keeps save as new, visibility and this device. Discard returns to the saved copy (replaces Revert to saved). Leaving isn't guarded: the draft keeps the changes, and a reload offers them back ("Yes, pick up where I left off" / "No, start from the saved one"; nothing overwrites the draft until you answer). Random and Import ask before replacing a character with unsaved changes; switching characters offers Save / Discard changes.
- NPC editor: saves with the save bar (one change per field, per attack/armour/special row, and visibility; images upload on their own and Discard keeps them); unsaved changes are guarded on Back, in-app links, Done and tab close (`src/ui/leaveGuard.ts`). The last step is Images & Sharing.

## Integration Gotchas
- Rules/skills/gear data are cached in `localStorage`; UI can run in cached/offline mode with stale data.
- Save may return conflict (`409`) if remote is newer; UI exposes Load Remote / Overwrite Remote (Overwrite sends `?force=1`). The lock value (`If-Unmodified-Since`) is the server's `updatedAt` from the last load/save in this browser (`ws_character_cloud_revisions_v1`), not the sheet's own `updatedAt`, which changes on every edit.
- Local storage (draft, "Save (LocalStorage)", last saved) writes `storageVersion: 2` records with gear kept whole. Older unmarked records stripped gear fields that matched the rules catalog; they are read back by filling catalog values first (from the `ws_rules_gear_json` cache), then defaults. `npm test` covers the round trip.
- My Characters lists device saves ("Saved on this device", Open/Delete) for everyone, including logged-out users.
- Public characters are intended for view-by-link; private characters are scoped to the owner.
- Gameplay-effect tags are stored on gear/feat entries and normalized into a top-level `gameplayEffects` array for calc requests (`derive-*` and `validate-sheet`); entity payloads are sent without embedded `gameplayEffects` fields for compatibility with current deployed calc behavior.
- Character API persistence schema currently rejects `gameplayEffects` on weapon/gear/feat records; cloud saves remove those transient UI fields before submit.
- Character groups are persisted via the shared `CharacterRecordV1` optional field `tags: string[]`; the UI labels this as `Groups`, and values sync through character API save/load for authenticated users.
- During schema migration, the builder can read/write legacy `armour` and new `armours` + `equippedArmourId` fields.
- [done] Catalog action rows now use tighter no-wrap action-group layout so `Preview` + `Buy ...` controls avoid awkward line breaks (with mobile wrap fallback).

- [done] Weapon rows now show keyword chips with tooltips sourced from Rules API `weapon_keywords.json`, including `X` keyword template matching (for example `Piercing 2`).
- [done] Gear row polish pass: hover highlighting for weapons/armour/items plus reusable equipped-row emphasis styling for equipped armour.
