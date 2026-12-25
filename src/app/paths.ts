// Paths of the builder's pages, kept apart from the pages themselves so the header and links can
// use them without pulling a page's code into the main bundle (pages load on demand, see App.tsx).
export const BESTIARY_PATH = "/bestiary";
export const GEAR_PATH = "/gear";
export const FEATS_PATH = "/feats";
export const MODERATION_PATH = "/moderation";
/** Admins: every account's characters. */
export const ADMIN_CHARACTERS_PATH = "/admin/characters";
export const PREGENS_PATH = "/pregens";
export const ENCOUNTERS_PATH = "/encounters";
export const MODULES_PATH = "/modules";
/** Places: stations, cities, ruins; each a list like a module. */
export const PLACES_PATH = "/places";
/** Campaigns: a GM's games, players join by invite code. */
export const CAMPAIGNS_PATH = "/campaigns";
/** Handouts: in the Library menu, and linked from the Modules page. */
export const HANDOUTS_PATH = "/handouts";
export const TABLES_PATH = "/tables";
export const OWLBEAR_PATH = "/owlbear";
export const CONNECT_PATH = "/connect";
/** Buying a module (/buy/:id) or the supporter unlock. */
export const BUY_PATH = "/buy";
export const buyPath = (what: string) => `${BUY_PATH}/${encodeURIComponent(what)}`;
/** Using a code for a module; the code itself comes after a #. */
export const REDEEM_PATH = "/redeem";
/** The Whisperspace extension for Owlbear Rodeo: the address to add it by. */
export const OWLBEAR_MANIFEST_URL = "https://obr.whisperspace.com/manifest.json";
