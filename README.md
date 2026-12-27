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

## Build and deploy

**`npm run build` puts the builder live:** `dist/` is what `https://builder.whisperspace.com/` serves. Don't run it by hand.
- Check: `npx tsc --noEmit -p . && npm test`. Try a build: `npx vite build --outDir <a scratch folder>`.
- Release: `npm run builder:deploy` from `/hdd/sites/whisperspace`, after Stuart says go. The `sdk` is built in, from beside this repo.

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

## Pages

| Address | What it is |
|---|---|
| `/` (`?step=`) | the character steps; `/characters` (My Characters), `/character/:id` (a sheet to view or share) |
| `/bestiary`, `/gear`, `/feats`, `/pregens`, `/encounters`, `/handouts`, `/tables` | the library: official, yours and the community's |
| `/modules`, `/places` | adventures, and the places they're set in, with files, versions, lore and export (PDF print view, Markdown, CSV) |
| `/campaigns` | a GM's campaigns: seats, party stash, downtime, journal, merchants, places, recaps |
| `/buy/:moduleId`, `/buy/supporter`, `/redeem#CODE` | buying, and using a module's code |
| `/settings` | the account, preferences, connections, purchases and refunds |
| `/connect`, `/owlbear` | signing in from Owlbear or Foundry, and how to play there |
| `/moderation`, `/admin/characters` | admins |

## Bestiary

`/bestiary` (code in `src/bestiary/`) lists and edits NPC stat blocks through the character API's `/npcs` endpoints (sdk platform client `listNpcs`/`createNpc`/...):

- List: scopes Official + mine (default), Official, Community (public), Mine, Everything (admins); filters by type, tier, Whisper-Touched and name/faction.
- `/bestiary/:id` shows the stat block; owners can edit/delete, anyone logged in can copy an NPC into their own list.
- `/bestiary/new` and `/bestiary/:id/edit`: step-by-step editor (Basics, Competencies, Attacks & Armour, Specials & Tactics, Images & Save) with a live stat block and the sdk validator's errors (block saving) and guideline warnings (don't).
- Pick-lists (Specials, Tactics, manifestations) come from the published rules chapter via `extractNpcRuleTables`; weapons/armour from the builder's gear data, referenced by `gearId`.
- Portrait/token uploads are available once the NPC is saved. Admins (session `user.isAdmin`) can set visibility to Official.

## Owlbear Rodeo

- `/owlbear` (`app/pages/OwlbearPage.tsx`, header "Play in Owlbear", and "Play it in Owlbear" after a save): adding the extension (manifest URL with Copy), Dice+, bringing a character in, what GMs use.
- `/connect` (`app/pages/ConnectPage.tsx`): confirms a sign-in from Owlbear or Foundry (the session link, rules-api `session-link.php`): log in if needed (you stay on the page; Google sign-in returns here too), check the code and where it was made, Connect. The Owlbear extension that opened the page hands its code over by `postMessage` (sdk `SESSION_LINK_HANDOFF`); otherwise the person types it. It is never in the address.

## Gear and Feats

Both pages are one catalog page (`src/catalog/CatalogPage.tsx`, configured by `gear/GearPage.tsx` and `feats/FeatsPage.tsx`; kinds in `gear/gearKinds.ts`, `feats/featKinds.ts`). `/feats` ("Feats & abilities") has three tabs: the rules' feats plus homebrew feats (`/feats/<id>`, `bareFirstKind` keeps those links), nanomantic effects (`/feats/nanomantic-effects/<id>`) and empathic abilities (`/feats/empathic-abilities/<id>`), each with homebrew. A homebrew feat named "Empath: <Path>" is a homebrew Empath path (the ability editor's Path choices include them). The Feats step's picker offers your homebrew feats in a group of their own, effects included. The Nanomancy step's Add effect offers homebrew effects (kept on the character as copies in `nanomancy.customEffects`, counted toward known effects); the Empathy step lists official abilities per path automatically and lets you add homebrew abilities per path (copies in `empathy.abilities`; abilities whose path feat was removed show under "Without their path").

`/pregens` (`src/pregens/PregensPage.tsx`) is the same catalog page for pregens: homebrew kind `pregen` holding a character snapshot (`entry.character`, checked against the character schema by the API; the owner's groups/tags are left out). Official pregens come first and say "Official"; the source filter is one-click chips (All / Official / Mine / Community / In my lists). "Use this pregen" (`app.startFromPregen`) opens a copy with a new id in the builder at Review; "+ Share a pregen" or My Characters → ⋯ → "Share as pregen…" (`/pregens?share=<characterId>`) opens the editor with a saved character picked (`catalog/PregenCharacterField.tsx`; editing keeps the snapshot until another is picked). Admins get an "Official" checkbox in the homebrew editor (any kind).

Loot tables are the Gear page's last tab (`/gear/loot-tables`; homebrew kind `loottable`, sdk `lootTable.ts`): weighted rows of official gear (weapon/armour by id, gear by name, as the OBR loot model names them), homebrew gear (carried whole) or credits, rolled `rolls` times. The editor's rows (`catalog/LootRowsField.tsx`, choices from `catalog/lootTableItems.ts`) show each row's chance; the detail lists chance and contents per row; **Roll** shows a result. The GM's Random loot in Owlbear rolls them too.

Encounters (`/encounters`, `src/encounters/EncountersPage.tsx`; homebrew kind `encounter`, sdk `encounter.ts`): groups of NPCs (picked from your NPCs, the official ones, and NPCs in your lists and lists you follow; each stores a snapshot of the record so a shared encounter works without access to the NPC), how many, hidden or not, plus an optional loot table (copied in) and ambush preset (`catalog/EncounterField.tsx`). The GM runs them from the Encounters tab at the table.

Handouts (`/handouts`, homebrew kind `handout`, sdk `handout.ts`): formatted text (up to 8000 characters; a Markdown subset from sdk `handoutText.ts`: # headings, **bold**, *italic*, ~~struck~~, ||redacted||, lists, quotes, dividers; toolbar and live preview in `catalog/HandoutTextField.tsx`, rendered by `catalog/HandoutText.tsx`, never as HTML) in one of six fonts (plain, typewriter, handwritten, print, terminal, display; bundled @fontsource files) and/or a picture uploaded with `catalog/ImageField.tsx` (`POST /homebrew/media`, stored with the NPC media). The GM shows them to players from Owlbear's Bestiary → Handouts….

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

## Accounts, limits and buying

- An account holds 10 characters, 30 with the supporter unlock (`characterLimit` on the session; the API refuses more with `409 character_limit`). Characters saved on the device don't count.
- Email confirmation: a new account is asked to confirm its address (`app/chrome/EmailConfirmBanner.tsx`); the emailed link comes back to `/?verify=<token>`, as a change of address does.
- Settings (`app/pages/SettingsPage.tsx`, `AccountDialogs.tsx`): password, email, deleting the account, preferences (kept on the account, `app/accountPreferences.ts`), integration keys.
- Buying (`src/shop/`): Stripe's own form in a frame, so card details never touch this page. `GET /purchases` says whether anything is for sale to this person (`adminsOnly` until buying is opened) and gives the key Stripe's form needs. Refunds are in Settings → Purchases, for 14 days.
- Module files and AI maps (`src/modules/ModuleFiles.tsx`), and which modules are locked, sold or opened by codes (`ModuleAccess.tsx`, `ModuleCodes.tsx`; admins for now).
- Modules and places you follow update by themselves unless you turn that off. Someone else's place shows what players may read until you choose Show GM content.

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
