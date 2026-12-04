// Issue #36 — the report language layer. A client report renders in the language chosen
// per report (ClientReport.lang), independently of the operator's dashboard language.
//
// This mirrors notifyI18n.ts on purpose: the frozen snapshot must never depend on the
// browser locale files (sections.ts §SECTION_TITLES_EN explains why), so the strings the
// client sees live here, server-side, one block per language. The operator's own UI
// (the editor, the section picker) keeps going through t()/repSection_* as before.
//
// ReportLang is NotifyLang: the same eight languages everywhere — alerts, digests,
// reports — so nl added for reports is also available for notifications and vice versa.

import type { NotifyLang } from "@/lib/notifyI18n";
import type { ReportSectionId } from "./sections";

export type ReportLang = NotifyLang;

export const normalizeReportLang = (_v: unknown): ReportLang => "en";

/** The dropdown in the report editor — native names, stable order, en first. */
export const REPORT_LANG_OPTIONS: { value: ReportLang; label: string }[] = [
  { value: "en", label: "English" },
];

/** BCP-47 tag for Intl formatting and the <html lang> attribute of the snapshot. */
export const REPORT_HTML_LANG: Record<ReportLang, string> = {
  en: "en",
};

/** Integer formatter per language (nl/de group with "." — the client reads 1.234, not 1,234). */
const intFmt = (tag: string) => {
  const nf = new Intl.NumberFormat(tag);
  return (n: number): string => nf.format(Math.round(n));
};
export const REPORT_FMT_INT: Record<ReportLang, (n: number) => string> = {
  en: intFmt("en-US"),

};

// ─── the template surface ─────────────────────────────────────────────────────
// Everything the client can read in the snapshot, the PDF and the e-mail. Plain keys
// for labels, functions where English interpolates — same convention as notifyI18n.

export interface ReportTpl {
  sectionTitles: Record<ReportSectionId, string>;
  // traffic
  clicks: string;
  impressions: string;
  ctr: string;
  avgPosition: string;
  vsPrev: (x: string) => string;
  dailyClicks: string;
  svgClickTitle: (date: string, n: string) => string;
  gscDates: (from: string, to: string) => string;
  // tables
  query: string;
  page: string;
  change: string;
  // positions
  top3: string;
  top10: string;
  keyword: string;
  positionCol: string;
  improved: string;
  declined: string;
  notCheckedYet: string;
  /** "Last found: {t}" badge under a rank row — the timestamp of the last successful check. */
  rankFoundAt: (t: string) => string;
  /** The same badge when the keyword has never had a successful check. */
  rankNeverFound: string;
  // local
  location: string;
  organic: string;
  mapPack: string;
  inPack: (n: number) => string;
  inPackSummary: (n: string) => string;
  noLocalKw: string;
  napStatus: string;
  // indexing
  indexed: string;
  notIndexed: string;
  notInspected: string;
  sitemapUrls: string;
  sinceDelta: (sign: string, n: string, date: string) => string;
  asOf: (date: string) => string;
  // audit
  healthScore: string;
  pagesCrawled: string;
  pagesWithIssues: string;
  issue: string;
  severity: string;
  pages: string;
  noIssues: string;
  cwvTitle: (n: string) => string;
  lcp: string;
  inp: string;
  cls: string;
  perf: string;
  lastAudit: (date: string) => string;
  // uptime
  uptime: string;
  incidents: string;
  started: string;
  cause: string;
  duration: string;
  ongoing: string;
  minutes: (n: number) => string;
  noIncidents: string;
  monitoredUrl: (url: string) => string;
  // backlinks
  newLinks: string;
  lostLinks: string;
  avgDrNew: (drLabel: string) => string;
  newLinkFrom: string;
  anchor: string;
  blSource: (provider: string) => string;
  // AI visibility
  mentionShare: string;
  citationShare: string;
  answersAnalysed: string;
  domain: string;
  citations: string;
  trackedQuestions: (n: string, days: number) => string;
  // reviews
  newReviews: string;
  avgRating: string;
  anonymous: string;
  ratingOf5: (r: string) => string;
  // summary / steps / document
  priorityLabel: string;
  noData: string;
  noNotes: string;
  dirWithPrev: (sign: string, pct: number, cur: string, prev: string) => string;
  dirOnly: (cur: string) => string;
  bestGrowth: (kw: string, delta: string) => string;
  prioIndexDrop: (n: string) => string;
  prioKeywordsLost: (n: string, kw: string, tail: string) => string;
  tailNow: (pos: number) => string;
  notFoundTail: string;
  prioAudit: (n: string, code: string) => string;
  prioBacklinks: (n: string, provider: string) => string;
  prioUptime: (n: string, date: string, cause: string) => string;
  stepRecover: (kw: string, loc: string, from: string, to: string) => string;
  trackedWord: string;
  notFound: string;
  stepInspect: (n: string) => string;
  stepFix: (code: string, n: string) => string;
  stepDoubleDown: (kw: string, n: string) => string;
  daysPeriod: (n: number) => string;
  madeWith: (linked: string) => string;
  generatedAt: (date: string) => string;
  logoAlt: string;
  // e-mail envelope (mail.ts)
  mailPeriod: (from: string, to: string) => string;
  openReport: string;
}

export const REPORT_L: Record<ReportLang, ReportTpl> = {
  en: {
    sectionTitles: { summary: "Summary", traffic: "Traffic", queries: "Top queries", pages: "Top pages", positions: "Positions", local_positions: "Local visibility", indexing: "Indexing", audit: "Site audit", uptime: "Uptime", backlinks: "Backlinks", reviews: "Reviews", work_done: "What we did", next_steps: "Next steps" },
    clicks: "Clicks", impressions: "Impressions", ctr: "CTR", avgPosition: "Avg position",
    vsPrev: x => `vs prev: ${x}`,
    dailyClicks: "Daily clicks",
    svgClickTitle: (date, n) => `${date}: ${n} clicks`,
    gscDates: (from, to) => `Google Search Console data: ${from} — ${to} (Search Console reports with a ~2-day delay).`,
    query: "Query", page: "Page", change: "Change",
    top3: "Top 3", top10: "Top 10", keyword: "Keyword", positionCol: "Position", improved: "Improved", declined: "Declined",
    notCheckedYet: "Rank tracker has not checked these keywords yet.",
    rankFoundAt: t => `Last found: ${t}`,
    rankNeverFound: "Not found yet",
    location: "Location", organic: "Organic", mapPack: "Map pack",
    inPack: n => `#${n} in pack`,
    inPackSummary: n => `${n} keyword(s) inside the map pack (places 1–3).`,
    noLocalKw: "No location-tracked keywords yet",
    napStatus: "Citation status (NAP)",
    indexed: "Indexed", notIndexed: "Not indexed", notInspected: "Not inspected", sitemapUrls: "Sitemap URLs",
    sinceDelta: (sign, n, date) => `${sign}${n} since ${date}`,
    asOf: date => `As of ${date}.`,
    healthScore: "Health score", pagesCrawled: "Pages crawled", pagesWithIssues: "Pages with issues",
    issue: "Issue", severity: "Severity", pages: "Pages",
    noIssues: "No issues recorded",
    cwvTitle: n => `Core Web Vitals (sample of ${n})`,
    lcp: "LCP, s", inp: "INP, ms", cls: "CLS", perf: "Perf.",
    lastAudit: date => `Last audit: ${date}.`,
    uptime: "Uptime", incidents: "Incidents", started: "Started", cause: "Cause", duration: "Duration",
    ongoing: "ongoing",
    minutes: n => `${n} min`,
    noIncidents: "No incidents in this period.",
    monitoredUrl: url => `Monitored URL: ${url}`,
    newLinks: "New links", lostLinks: "Lost links",
    avgDrNew: dr => `Avg ${dr} of new donors`,
    newLinkFrom: "New link from", anchor: "Anchor",
    blSource: p => `Source: ${p} link index. New = links the provider first saw during this period; lost = links it reported lost during this period. Figures from other link indexes will differ.`,
    mentionShare: "Mention share", citationShare: "Citation share", answersAnalysed: "Answers analysed",
    domain: "Domain", citations: "Citations",
    trackedQuestions: (n, d) => `${n} tracked question(s), last ${d} days.`,
    newReviews: "New reviews", avgRating: "Average rating",
    anonymous: "Anonymous",
    ratingOf5: r => `${r} / 5`,
    priorityLabel: "Priority:",
    noData: "No data for this period",
    noNotes: "No notes for this period",
    dirWithPrev: (sign, pct, cur, prev) => `Clicks ${sign}${pct}% vs the previous period (${cur} vs ${prev}).`,
    dirOnly: cur => `${cur} clicks this period.`,
    bestGrowth: (kw, delta) => `Best growth — “${kw}” (${delta} clicks).`,
    prioIndexDrop: n => `${n} page(s) dropped out of the Google index during the period.`,
    prioKeywordsLost: (n, kw, tail) => `${n} tracked keyword(s) lost positions — “${kw}” ${tail}.`,
    tailNow: pos => `now #${pos}`,
    notFoundTail: "no longer found",
    prioAudit: (n, code) => `Audit: ${n} page(s) with “${code}”.`,
    prioBacklinks: (n, p) => `${n} backlink(s) lost in this period (per ${p}).`,
    prioUptime: (n, date, cause) => `Uptime: ${n} incident(s), latest ${date} (${cause}).`,
    stepRecover: (kw, loc, from, to) => `Recover “${kw}”${loc} — ${from} → ${to}.`,
    trackedWord: "tracked",
    notFound: "not found",
    stepInspect: n => `Inspect the ${n} page(s) Google reports as not indexed.`,
    stepFix: (code, n) => `Fix “${code}” on ${n} page(s).`,
    stepDoubleDown: (kw, n) => `Double down on “${kw}” (+${n} clicks).`,
    daysPeriod: n => `(${n} days)`,
    madeWith: linked => `Made with ${linked}`,
    generatedAt: date => `Generated ${date}`,
    logoAlt: "logo",
    mailPeriod: (from, to) => `Period: ${from} — ${to}`,
    openReport: "Open the report",
  },
};
