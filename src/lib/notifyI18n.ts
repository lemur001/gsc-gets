// Server-side i18n for Telegram/Slack notifications (alerts + digests). The browser's
// LanguageProvider can't help here — schedulers run headless — so the UI saves the
// user's current language into alertSettings/digestSettings and the templates below
// render in that language. Same locales as the app: en / ru / uk / fr / es / de / zh / nl
// (nl joined with the per-report language work, issue #36).

import type { UptimeCause } from "@/lib/uptime/types";

export type NotifyLang = "en";

export const normalizeLang = (_v: unknown): NotifyLang => "en";

type Tpl = {
  // alerts
  rankDropTitle: (kw: string) => string;
  rankDropMsg: (site: string, kw: string, country: string, drop: number, from: number | null, to: number | null) => string;
  trafficDropTitle: (site: string) => string;
  trafficDropMsg: (site: string, pct: number, from: number, to: number) => string;
  sslTitle: (site: string) => string;
  sslMsg: (site: string, days: number) => string;
  auditTitle: (site: string) => string;
  auditMsg: (site: string, score: number, bad: number, total: number) => string;
  // Noindex triage (lib/audit/noindex.ts): kind says what closed; pages = "/a, /b" for kind "pages".
  noindexTitle: (site: string) => string;
  noindexMsg: (site: string, kind: "homepage" | "sitewide" | "pages", count: number, pages: string) => string;
  lostLinkTitle: (site: string) => string;
  lostLinkMsg: (site: string, count: number, domains: string, minDr: number) => string;
  // digest
  digestTitleAll: string;
  digestTitleTag: (tag: string) => string;
  digestWindow: (days: number, date: string) => string;
  digestRange: (from: string, to: string) => string;
  digestPrevRange: (from: string, to: string) => string;
  digestMore: (n: number) => string;
  digestNoSitesTag: (tag: string) => string;
  digestNoSites: string;
  totalClicks: (cur: number, delta: string) => string;
  moreSites: (n: number) => string;
  winners: string;
  losers: string;
  rankMoves: string;
  aiSummary: string;
  unitClicks: string;
  unitImpr: string;
  allTime: string;
  portfolio: (n: number, up: number, down: number) => string;
  clicksLine: (cur: string, delta: string, impr: string, imprDelta: string) => string;
  topGainers: string;
  topLosers: string;
  strikingHdr: (n: number) => string;
  strikingRow: (kw: string, site: string, pos: string, impr: string) => string;
  attentionHdr: string;
  attentionDrop: (site: string, pct: number) => string;
  engineHdr: (name: string) => string;
  engineTotals: (clicks: string, impr: string) => string;
  engineTopSite: (name: string, clicks: string, impr: string) => string;
  // backlinks digest + alerts
  dglSectionTitle: string;
  dglNew: string;
  dglLost: string;
  dglNet: string;
  dglFavoriteLost: (links: string) => string;
  dglFavoriteDowngraded: (links: string) => string;
  dglRelDowngrade: (n: number) => string;
  dglTopLossDomains: (list: string) => string;
  dglAnomaly: string;
  dglAnomalyHint: (n: number, x: string) => string;
  dglBaselineBuilding: string;
  dglNoFullExport: string;
  dglNoChange: string;
  dglWhatLost: string;
  dglWhatDowngraded: string;
  dglWhatTargetChanged: string;
  dglWhatAnchorChanged: string;
  alertPurchasedTitle: (site: string) => string;
  alertPurchasedBody: (n: number, lines: string) => string;
  alertBacklinkLossTitle: (site: string) => string;
  alertBacklinkLossBody: (n: number, x: string) => string;
  alertFavoriteLinkTitle: (site: string) => string;
  alertFavoriteLinkBody: (url: string, what: string) => string;
  balanceLowTitle: (provider: string) => string;
  balanceLowMsg: (provider: string, left: string, pct: number | null) => string;
  providerDownTitle: (provider: string) => string;
  providerDownMsg: (provider: string, failures: number) => string;
  // drops watch: a watched domain became free
  dropsWatchTitle: (n: number) => string;
  dropsWatchRow: (domain: string, dr: string, refs: string) => string;
  // serp monitor: a run shook the SERP harder than the project's own baseline
  serpmonStormTitle: (project: string) => string;
  serpmonStormScore: (score: string, share: string) => string;
  serpmonStormKeywords: (list: string) => string;
  serpmonStormHosts: (list: string) => string;
  serpmonTestPrefix: string;
  // R+ publishing: a deferred (scheduled) post hit the uniqueness gate or a respin failure
  // at send time — planning was hours/days ago, so the outcome must be pushed, not just stored.
  publishBlockedTitle: (site: string) => string;
  publishBlockedMsg: (post: string, reason: string, also?: number) => string;
  // wave-oct (CONTRACT.md §8): uptime monitor, index losses, brand mentions, channel tests.
  // `dur` arguments are pre-formatted by formatDuration below ("12 min", "2 ч 5 мин").
  uptimeDownTitle: (site: string) => string;
  uptimeDownMsg: (site: string, url: string, cause: string, since: string) => string;
  uptimeStillDownMsg: (site: string, dur: string) => string;
  uptimeUpTitle: (site: string) => string;
  uptimeUpMsg: (site: string, dur: string) => string;
  uptimeDegradedMsg: (site: string, ms: number) => string;
  uptimeCause: (code: UptimeCause, http: number | null) => string;
  indexLossTitle: (site: string) => string;
  indexLossMsg: (site: string, n: number, lines: string) => string;
  mentionsNotifyTitle: (site: string) => string;
  mentionsNotifyMsg: (site: string, n: number, lines: string) => string;
  notifyTestMsg: (channel: string) => string;
  // wave-nov (CONTRACT.md §5) — backlink toxicity (N2, event "alert"), GBP reviews + map-pack
  // changes (N3/N4, event "local"), rising queries (N5, event "trend" + the digest section),
  // widget leads (N9, event "lead"), report sending (N8, event "digest").
  toxicNewTitle: (site: string) => string;
  toxicNewMsg: (site: string, n: number, lines: string) => string;
  gbpReviewTitle: (site: string, rating: number) => string;
  gbpReviewMsg: (site: string, author: string, rating: number, text: string) => string;
  localPackTitle: (site: string) => string;
  localPackMsg: (site: string, lines: string) => string;
  trendsTitle: (site: string) => string;
  trendsMsg: (site: string, lines: string) => string;
  digestTrends: string;
  leadNewTitle: (domain: string) => string;
  leadNewMsg: (domain: string, email: string, score: number, top: string) => string;
  reportSentMsg: (title: string, to: string) => string;
  // Issue #32 — scheduled backups (event "backup"): failures of the scheduled run, and a
  // local success whose SFTP upload failed (the offsite copy is the point of the feature).
  backupFailedTitle: string;
  backupFailedMsg: (when: string, error: string) => string;
  backupUploadFailedTitle: string;
  backupUploadFailedMsg: (when: string, file: string, error: string) => string;
};

// Downtime formatting for push messages: the two most significant non-zero units of
// d/h/min/s, so "12 мин" fits where "12 minutes 0 seconds" would wrap.
const DUR_UNITS: Record<NotifyLang, { d: string; h: string; min: string; s: string }> = {
  en: { d: "d",   h: "h",   min: "min", s: "s" },
};

export function formatDuration(ms: number, lang: NotifyLang): string {
  const u = DUR_UNITS[lang];
  const total = Math.max(0, Math.floor(ms / 1000));
  const parts: { n: number; unit: string }[] = [];
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3_600);
  const min = Math.floor((total % 3_600) / 60);
  const s = total % 60;
  if (d) parts.push({ n: d, unit: u.d });
  if (h) parts.push({ n: h, unit: u.h });
  if (min) parts.push({ n: min, unit: u.min });
  if (s) parts.push({ n: s, unit: u.s });
  const top = parts.slice(0, 2);
  if (!top.length) return `0 ${u.s}`;
  return top.map(p => `${p.n} ${p.unit}`).join(" ");
}

export const NOTIFY_L: Record<NotifyLang, Tpl> = {
  en: {
    rankDropTitle: kw => `📉 Rank drop: ${kw}`,
    rankDropMsg: (site, kw, country, drop, from, to) => `*${site}* — "${kw}" (${country}) fell ${drop} positions: ${from} → ${to}.`,
    trafficDropTitle: site => `🔻 Traffic drop: ${site}`,
    trafficDropMsg: (site, pct, from, to) => `*${site}* — clicks down ${pct}% week-over-week: ${from} → ${to}.`,
    sslTitle: site => `🔒 SSL expiring: ${site}`,
    sslMsg: (site, days) => `*${site}* — SSL certificate expires in ${days} day(s). Renew it (certbot renew / check auto-renewal).`,
    lostLinkTitle: site => `🔗 Lost backlinks: ${site}`,
    lostLinkMsg: (site, count, domains, minDr) => `*${site}* — ${count} referring domain(s) with DR ≥ ${minDr} disappeared: ${domains}.`,
    auditTitle: site => `🩺 Low audit score: ${site}`,
    auditMsg: (site, score, bad, total) => `*${site}* — site audit health score is ${score}/100 (${bad}/${total} pages with issues). Check the Audit tab.`,
    noindexTitle: site => `🚫 Noindex on ${site}`,
    noindexMsg: (site, kind, count, pages) => `*${site}* — ${kind === "homepage" ? `the homepage is closed from indexing (noindex) — search engines will drop it` : kind === "sitewide" ? `almost every page is closed from indexing (noindex)` : `noindex appeared on ${count} page(s) that were indexable before: ${pages}`}. Check the Audit tab.`,
    digestTitleAll: "📊 GSC Gets digest — all sites",
    digestTitleTag: tag => `📊 GSC Gets digest — tag "${tag}"`,
    digestWindow: (days, date) => `_Last ${days} days vs previous ${days} days · ${date}_`,
    digestRange: (from, to) => `_Period: ${from} — ${to}_`,
    digestPrevRange: (from, to) => `_vs ${from} — ${to}_`,
    digestMore: n => `…and ${n} more`,
    digestNoSitesTag: tag => `No sites carry the tag "${tag}".`,
    digestNoSites: "No sites connected yet.",
    totalClicks: (cur, delta) => `*Total clicks:* ${cur} (${delta} vs prev)`,
    moreSites: n => `…and ${n} more sites`,
    winners: "*🏆 Winner queries:*",
    losers: "*⚠️ Loser queries:*",
    rankMoves: "*📍 Rank movements:*",
    aiSummary: "🤖 *AI summary:*",
    unitClicks: "clicks",
    unitImpr: "impressions",
    allTime: "all time",
    portfolio: (n, up, down) => `*Portfolio:* ${n} sites · 🟢 ${up} up · 🔴 ${down} down`,
    clicksLine: (cur, delta, impr, imprDelta) => `*Clicks:* ${cur} (${delta}) · *Impressions:* ${impr} (${imprDelta})`,
    topGainers: "*📈 Biggest gainers (sites):*",
    topLosers: "*📉 Biggest drops (sites):*",
    strikingHdr: n => `*🎯 Striking distance (pos 4–20): ${n} keywords*`,
    strikingRow: (kw, site, pos, impr) => `  ${kw} — ${site} · pos ${pos} · ${impr} impr`,
    attentionHdr: "*🚨 Needs attention:*",
    attentionDrop: (site, pct) => `  ${site} — traffic down ${pct}%`,
    engineHdr: name => `*🔎 ${name} (live):*`,
    engineTotals: (clicks, impr) => `  ${clicks} clicks · ${impr} impressions`,
    engineTopSite: (name, clicks, impr) => `  ${name} — ${clicks} clicks · ${impr} impr`,
    dglSectionTitle: "*🔗 Links:*",
    dglNew: "new links",
    dglLost: "lost links",
    dglNet: "net change",
    dglFavoriteLost: links => `  ⭐ Favourite links lost: ${links}`,
    dglFavoriteDowngraded: links => `  ⭐ Favourite links downgraded to nofollow: ${links}`,
    dglRelDowngrade: n => `  ${n} links became nofollow / sponsored / ugc`,
    dglTopLossDomains: list => `  Most losses by donor domain: ${list}`,
    dglAnomaly: "  🚨 Unusual link loss",
    dglAnomalyHint: (n, x) => `  ${n} links lost — ${x}× the usual rate for this period.`,
    dglBaselineBuilding: "  Not enough history yet to judge link losses — collecting a baseline.",
    dglNoFullExport: "  No complete backlink export yet, so losses are not reported.",
    dglNoChange: "  No link changes this period.",
    dglWhatLost: "the link is gone",
    dglWhatDowngraded: "downgraded to nofollow / sponsored / ugc",
    dglWhatTargetChanged: "now points somewhere else",
    dglWhatAnchorChanged: "the anchor was replaced",
    alertPurchasedTitle: site => `💸 Bought links changed: ${site}`,
    alertPurchasedBody: (n, lines) => `${n} purchased placement(s) changed:\n${lines}`,
    alertBacklinkLossTitle: site => `🔗 Unusual backlink loss on ${site}`,
    alertBacklinkLossBody: (n, x) => `${n} backlinks lost since the last check — ${x}× the usual rate.`,
    alertFavoriteLinkTitle: site => `⭐ A favourite link changed on ${site}`,
    alertFavoriteLinkBody: (url, what) => `${url} — ${what}`,
    balanceLowTitle: provider => `💸 Low balance: ${provider}`,
    balanceLowMsg: (provider, left, pct) => pct != null ? `*${provider}*: ${left} left (${pct}% of the limit).` : `*${provider}*: ${left} left.`,
    providerDownTitle: provider => `🚨 Provider down: ${provider}`,
    providerDownMsg: (provider, n) => `*${provider}* failed ${n}× in the last hour.`,
    dropsWatchTitle: (n) => `\u{1F3AF} Watched domain${n > 1 ? "s" : ""} freed (${n}):`,
    dropsWatchRow: (d, dr, refs) => `\u{1F7E2} ${d} \u2014 DR ${dr}, refdomains ${refs}`,
    serpmonStormTitle: p => `\u{1F32A} SERP storm: ${p}`,
    serpmonStormScore: (score, share) => `Storm score ${score} \u00B7 ${share} of keywords above their usual churn`,
    serpmonStormKeywords: list => `Most shaken keywords: ${list}`,
    serpmonStormHosts: list => `Most entries and exits: ${list}`,
    serpmonTestPrefix: "\u{1F9EA} TEST \u2014 fabricated data, not a real storm:",
    publishBlockedTitle: site => `\u{1F6AB} Scheduled post blocked: ${site}`,
    publishBlockedMsg: (post, reason, also) => `*${post}* hit the publish gate at send time:\n${reason}\nRewrite the text and publish it as a new post \u2014 there is no override.${also ? `\n\u2026and ${also} more post(s) of this site blocked in the same run \u2014 see /publishing.` : ""}`,
    uptimeDownTitle: site => `\u{1F534} ${site} is down`,
    uptimeDownMsg: (site, url, cause, since) => `*${site}* is not responding.\nURL: ${url}\nReason: ${cause}\nSince: ${since}`,
    uptimeStillDownMsg: (site, dur) => `*${site}* is still down (${dur}).`,
    uptimeUpTitle: site => `\u{1F7E2} ${site} is back`,
    uptimeUpMsg: (site, dur) => `*${site}* is responding again. Downtime: ${dur}.`,
    uptimeDegradedMsg: (site, ms) => `\u{1F7E1} *${site}* is slow: ${ms} ms.`,
    uptimeCause: (code, http) => {
      switch (code) {
        case "timeout": return "timeout";
        case "dns": return "DNS error";
        case "tls": return "SSL/TLS error";
        case "connect": return "connection refused";
        case "http_status": return http != null ? `HTTP ${http}` : "error";
        case "keyword_missing": return "expected text not found";
        case "redirect_loop": return "redirect loop";
        case "blocked_target": return "address not allowed";
        default: return "error";
      }
    },
    indexLossTitle: site => `\u{1F4C9} ${site}: pages left Google's index`,
    indexLossMsg: (site, n, lines) => `*${site}* \u2014 ${n} page(s) with traffic are no longer indexed:\n${lines}`,
    mentionsNotifyTitle: site => `\u{1F4F0} New mentions of ${site}`,
    mentionsNotifyMsg: (site, n, lines) => `*${site}* \u2014 ${n} new mention(s):\n${lines}`,
    notifyTestMsg: channel => `\u2705 GSC Gets test message via ${channel}.`,
    toxicNewTitle: site => `\u2623\uFE0F ${site}: new toxic backlinks`,
    toxicNewMsg: (site, n, lines) => `*${site}* \u2014 ${n} new toxic referring domain(s):\n${lines}`,
    gbpReviewTitle: (site, rating) => `\u2B50 ${site}: new ${rating}\u2605 review`,
    gbpReviewMsg: (site, author, rating, text) => `*${site}* \u2014 ${author}, ${rating}\u2605:\n${text}`,
    localPackTitle: site => `\u{1F4CD} ${site}: map pack changes`,
    localPackMsg: (site, lines) => `*${site}*:\n${lines}`,
    trendsTitle: site => `\u{1F4C8} ${site}: rising queries`,
    trendsMsg: (site, lines) => `*${site}*:\n${lines}`,
    digestTrends: "Rising queries",
    leadNewTitle: domain => `\u{1F4E5} New lead: ${domain}`,
    leadNewMsg: (domain, email, score, top) => `*${domain}* \u00B7 ${email}\nScore ${score}/100\nTop issues: ${top}`,
    reportSentMsg: (title, to) => `\u{1F4C4} Report \u201C${title}\u201D sent to ${to}.`,
    backupFailedTitle: "\u{1F4BE} GSC Gets backup failed",
    backupFailedMsg: (when, error) => `GSC Gets scheduled backup failed at ${when} UTC.\n\nError: ${error}\n\nThe next attempt runs at the next fire of the backup schedule; "Back up now" in Settings \u2192 Backups retries immediately.`,
    backupUploadFailedTitle: "\u{1F4BE} Backup saved \u2014 upload failed",
    backupUploadFailedMsg: (when, file, error) => `GSC Gets saved the local backup (${file}) at ${when} UTC, but the SFTP upload failed.\n\nError: ${error}\n\nThe backup is in this server's backups/ directory; fix the SFTP settings and use "Back up now" to retry.`,
  },
};
