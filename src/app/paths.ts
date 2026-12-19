// Paths of the builder's pages, kept apart from the pages themselves so the header and links can
// use them without pulling a page's code into the main bundle (pages load on demand, see App.tsx).
export const BESTIARY_PATH = "/bestiary";
export const GEAR_PATH = "/gear";
export const FEATS_PATH = "/feats";
export const MODERATION_PATH = "/moderation";
export const PREGENS_PATH = "/pregens";
export const ENCOUNTERS_PATH = "/encounters";
export const MODULES_PATH = "/modules";
/** Campaigns: a GM's games, players join by invite code. */
export const CAMPAIGNS_PATH = "/campaigns";
/** Handouts: made for modules, so reached from the Modules page (the header lights up Modules). */
export const HANDOUTS_PATH = "/handouts";
export const TABLES_PATH = "/tables";
export const OWLBEAR_PATH = "/owlbear";
export const CONNECT_PATH = "/connect";
/** The Whisperspace extension for Owlbear Rodeo: the address to add it by. */
export const OWLBEAR_MANIFEST_URL = "https://obr.whisperspace.com/manifest.json";
