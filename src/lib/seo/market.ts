// Which search market a site belongs to.
//
// Every keyword number in this app is bought per country and cached under `(keyword, country,
// provider)`. That makes the market a correctness property, not a preference: research a Bosnian
// site as `us` and the answer is not merely less useful, it is filed where the Bosnian view will
// never look for it — so the money is spent and the screen still shows an em dash.
//
// Hence the one rule this module exists to enforce: **an unknown market resolves to null, never
// to a default.** Order: the owner's override, then the country Search Console reports most
// impressions from (detectedMarket), then an unambiguous ccTLD.

/**
 * ccTLDs that name a country unambiguously.
 *
 * Deliberately not exhaustive and deliberately not clever. `.gr` is Greece; `.io`, `.co`, `.ai`,
 * `.tv`, `.me` and friends are sold worldwide as generic names and say nothing about audience —
 * `.me` in particular is Montenegro's ccTLD and is almost never used for Montenegro, so it is
 * absent here on purpose. Only entries that are right far more often than wrong belong in this
 * table; everything else is left to the human.
 */
const CCTLD_MARKET: Record<string, string> = {
  gr: "gr", fr: "fr", de: "de", es: "es", it: "it", pt: "pt", nl: "nl", be: "be",
  pl: "pl", cz: "cz", sk: "sk", hu: "hu", ro: "ro", bg: "bg", hr: "hr", rs: "rs",
  ba: "ba", si: "si", mk: "mk", al: "al", ua: "ua", ru: "ru", by: "by", kz: "kz",
  se: "se", no: "no", dk: "dk", fi: "fi", ie: "ie", at: "at", ch: "ch",
  uk: "gb", ca: "ca", au: "au", nz: "nz", jp: "jp", kr: "kr", cn: "cn", in: "in",
  br: "br", mx: "mx", ar: "ar", cl: "cl", tr: "tr", il: "il", za: "za", eg: "eg",
  ae: "ae", sg: "sg", my: "my", th: "th", vn: "vn", id: "id", ph: "ph",
};

/** The last dot-segment of a hostname, lowercased. `"sc-domain:foo.co.uk"` → `"uk"`. */
export function tldOf(urlOrDomain: string): string {
  const raw = String(urlOrDomain || "")
    .replace(/^sc-domain:/i, "")
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .replace(/^www\./i, "")
    .toLowerCase()
    .trim();
  const parts = raw.split(".").filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

/** The market a domain implies on its own, or null when its TLD is generic. */
export function marketFromDomain(urlOrDomain: string): string | null {
  return CCTLD_MARKET[tldOf(urlOrDomain)] ?? null;
}

export interface SiteMarketInput {
  url?: string | null;
  siteId?: string | null;
  market?: string | null;
  /** Set automatically from the site's top Search Console country. Used when `market` is empty. */
  detectedMarket?: string | null;
}

/**
 * The resolution chain, in the only order that is safe:
 *
 *   1. what the human set on the site — always wins, including over a contradicting ccTLD,
 *      because an English-language `.gr` site targeting the UK is a real thing;
 *   2. what the ccTLD says, when it says anything;
 *   3. null — "ask, do not guess".
 */
export function marketFor(site: SiteMarketInput): string | null {
  const explicit = (site.market || "").trim().toLowerCase();
  if (explicit) return explicit;
  // Next, the country Search Console itself says most impressions come from (see marketDetect.ts).
  const detected = (site.detectedMarket || "").trim().toLowerCase();
  if (/^[a-z]{2}$/.test(detected)) return detected;
  return marketFromDomain(site.url || site.siteId || "");
}

/** Search Console reports countries as ISO 3166 alpha-3 ("usa"); keyword data wants alpha-2. */
export const ISO3_TO_ISO2: Record<string, string> = {
  afg:"af", ala:"ax", alb:"al", dza:"dz", asm:"as", and:"ad", ago:"ao", aia:"ai",
  ata:"aq", atg:"ag", arg:"ar", arm:"am", abw:"aw", aus:"au", aut:"at", aze:"az",
  bhs:"bs", bhr:"bh", bgd:"bd", brb:"bb", blr:"by", bel:"be", blz:"bz", ben:"bj",
  bmu:"bm", btn:"bt", bol:"bo", bes:"bq", bih:"ba", bwa:"bw", bvt:"bv", bra:"br",
  iot:"io", brn:"bn", bgr:"bg", bfa:"bf", bdi:"bi", cpv:"cv", khm:"kh", cmr:"cm",
  can:"ca", cym:"ky", caf:"cf", tcd:"td", chl:"cl", chn:"cn", cxr:"cx", cck:"cc",
  col:"co", com:"km", cog:"cg", cod:"cd", cok:"ck", cri:"cr", civ:"ci", hrv:"hr",
  cub:"cu", cuw:"cw", cyp:"cy", cze:"cz", dnk:"dk", dji:"dj", dma:"dm", dom:"do",
  ecu:"ec", egy:"eg", slv:"sv", gnq:"gq", eri:"er", est:"ee", swz:"sz", eth:"et",
  flk:"fk", fro:"fo", fji:"fj", fin:"fi", fra:"fr", guf:"gf", pyf:"pf", atf:"tf",
  gab:"ga", gmb:"gm", geo:"ge", deu:"de", gha:"gh", gib:"gi", grc:"gr", grl:"gl",
  grd:"gd", glp:"gp", gum:"gu", gtm:"gt", ggy:"gg", gin:"gn", gnb:"gw", guy:"gy",
  hti:"ht", hmd:"hm", vat:"va", hnd:"hn", hkg:"hk", hun:"hu", isl:"is", ind:"in",
  idn:"id", irn:"ir", irq:"iq", irl:"ie", imn:"im", isr:"il", ita:"it", jam:"jm",
  jpn:"jp", jey:"je", jor:"jo", kaz:"kz", ken:"ke", kir:"ki", prk:"kp", kor:"kr",
  kwt:"kw", kgz:"kg", lao:"la", lva:"lv", lbn:"lb", lso:"ls", lbr:"lr", lby:"ly",
  lie:"li", ltu:"lt", lux:"lu", mac:"mo", mdg:"mg", mwi:"mw", mys:"my", mdv:"mv",
  mli:"ml", mlt:"mt", mhl:"mh", mtq:"mq", mrt:"mr", mus:"mu", myt:"yt", mex:"mx",
  fsm:"fm", mda:"md", mco:"mc", mng:"mn", mne:"me", msr:"ms", mar:"ma", moz:"mz",
  mmr:"mm", nam:"na", nru:"nr", npl:"np", nld:"nl", ncl:"nc", nzl:"nz", nic:"ni",
  ner:"ne", nga:"ng", niu:"nu", nfk:"nf", mkd:"mk", mnp:"mp", nor:"no", omn:"om",
  pak:"pk", plw:"pw", pse:"ps", pan:"pa", png:"pg", pry:"py", per:"pe", phl:"ph",
  pcn:"pn", pol:"pl", prt:"pt", pri:"pr", qat:"qa", reu:"re", rou:"ro", rus:"ru",
  rwa:"rw", blm:"bl", shn:"sh", kna:"kn", lca:"lc", maf:"mf", spm:"pm", vct:"vc",
  wsm:"ws", smr:"sm", stp:"st", sau:"sa", sen:"sn", srb:"rs", syc:"sc", sle:"sl",
  sgp:"sg", sxm:"sx", svk:"sk", svn:"si", slb:"sb", som:"so", zaf:"za", sgs:"gs",
  ssd:"ss", esp:"es", lka:"lk", sdn:"sd", sur:"sr", sjm:"sj", swe:"se", che:"ch",
  syr:"sy", twn:"tw", tjk:"tj", tza:"tz", tha:"th", tls:"tl", tgo:"tg", tkl:"tk",
  ton:"to", tto:"tt", tun:"tn", tur:"tr", tkm:"tm", tca:"tc", tuv:"tv", uga:"ug",
  ukr:"ua", are:"ae", gbr:"gb", usa:"us", umi:"um", ury:"uy", uzb:"uz", vut:"vu",
  ven:"ve", vnm:"vn", vgb:"vg", vir:"vi", wlf:"wf", esh:"eh", yem:"ye", zmb:"zm",
  zwe:"zw", xkk:"xk",
};

/** True when the site has no market and none can be inferred — the case the UI must surface. */
export function marketIsUnknown(site: SiteMarketInput): boolean {
  return marketFor(site) === null;
}
