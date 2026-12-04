// N8 — the frozen-snapshot renderer. Pure module: data in, HTML string out. No Prisma,
// no React, no network — so the exact HTML a client will receive is unit-testable.
//
// The output is deliberately boring and self-contained:
//   • inline <style>, inline SVG for the chart, logo as a data-URL — one file, no
//     external requests, renders offline and survives the site re-designing itself;
//   • NO <script> of any kind (the snapshot is e-mailed and iframed — executable content
//     there would be a liability with zero benefit for a static document);
//   • print CSS: @page A4, a page break before every section, so "Save as PDF" from a
//     browser produces the same layout the Playwright PDF would;
//   • the only branding voice is the operator's (white-label): GSC Gets is named only
//     when reportBranding.showPoweredBy is on.
//
// Issue #36: every client-visible string comes from ./i18n (REPORT_L) — one block per
// language, chosen per report (ClientReport.lang), NOT from the browser locale files.
// buildSummary/buildNextSteps/searchDates/clicksSvg default to English so the pure
// helpers stay callable the way the tests always called them.

import type { ReportBranding } from "./branding";
import { DEFAULT_BRANDING } from "./branding";
import type { ReportSectionId } from "./sections";
import { REPORT_FMT_INT, REPORT_HTML_LANG, REPORT_L, type ReportLang, type ReportTpl } from "./i18n";
import { providerLabel } from "@/lib/seo/backlinkProvider";
import type { ReportData } from "./collect";
import { rankSuccessState, rankSuccessStamp } from "@/lib/rankFreshness";

/**
 * "Last found" badge under a rank row — present only when the row carries `foundAt`
 * (older report snapshots predate the key and omit it silently). Same fresh/stale clock
 * as the Positions UI (72h); the copy comes from the report's own locale, not a hardcoded one.
 */
function rankFoundHtml(foundAt: string | null | undefined, L: ReportTpl): string {
  if (foundAt === undefined) return "";
  const state = rankSuccessState(foundAt);
  if (state === "never" || foundAt == null) {
    return badgeHtml(L.rankNeverFound, true);
  }
  return badgeHtml(L.rankFoundAt(rankSuccessStamp(foundAt)), state !== "fresh");
}

function badgeHtml(text: string, warn: boolean): string {
  const style = warn
    ? "color:#B45309;background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.45);"
    : "color:#64748b;border:1px solid transparent;";
  return `<div style="${style}display:inline-block;margin-top:4px;padding:2px 6px;border-radius:4px;font-size:11px;font-weight:700;line-height:1.35;white-space:normal;">${escapeHtml(text)}</div>`;
}

// ─── small pure helpers ───────────────────────────────────────────────────────

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}


const fmtDate = (iso: string): string => iso.slice(0, 10);

/** +18 % / −4 % against the previous period; null (no baseline or no value) is "—", never "+0 %". */
export function fmtDeltaPct(current: number | null, previous: number | null): string {
  if (current == null || previous == null || previous === 0) return "—";
  const pct = (current - previous) / previous * 100;
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  return `${sign}${Math.abs(pct).toFixed(0)}%`;
}

/** +1 234 / −56 with the language's own digit grouping (render context `fi`). */
const signedOf = (fi: (n: number) => string) => (n: number): string =>
  `${n > 0 ? "+" : n < 0 ? "−" : ""}${fi(Math.abs(n))}`;

// ─── deterministic summary ────────────────────────────────────────────────────

export interface SummaryLine { label: string; text: string }
export interface SummaryResult { direction: string | null; win: string | null; priority: string | null; priorities?: string[] }

/**
 * The "AI summary" without the AI: direction, best win and the top priority, read straight
 * off the numbers. Deterministic — the same data always produces the same sentence, which
 * is what a frozen snapshot demands (and a client comparing two months expects). No
 * forecasts: everything said happened inside the period.
 */
export function buildSummary(data: ReportData, L: ReportTpl = REPORT_L.en, fi: (n: number) => string = REPORT_FMT_INT.en): SummaryResult {
  const parts: SummaryResult = { direction: null, win: null, priority: null };
  const signed = signedOf(fi);

  const t = data.traffic;
  if (t) {
    const clicks = t.current.clicks;
    const prev = t.previous?.clicks ?? null;
    if (prev != null && prev > 0) {
      const pct = Math.round((clicks - prev) / prev * 100);
      const sign = pct > 0 ? "+" : "−";
      parts.direction = L.dirWithPrev(sign, Math.abs(pct), fi(clicks), fi(prev));
    } else if (clicks > 0) {
      parts.direction = L.dirOnly(fi(clicks));
    }
  }

  if (data.queries) {
    const movers = data.queries.rows.filter(r => r.delta != null && (r.delta ?? 0) !== 0);
    const best = movers.sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))[0];
    if (best && (best.delta ?? 0) > 0) {
      parts.win = L.bestGrowth(best.key, signed(best.delta ?? 0));
    }
  }

  // Priority: the first problem the data actually shows, in a fixed order an operator can
  // argue with. Only counts that are known (null ≠ 0 is the rule everywhere here).
  const priorities: string[] = [];
  const ix = data.indexing;
  if (ix?.first && ix.latest) {
    const drop = ix.first.indexed - ix.latest.indexed;
    if (drop > 0) priorities.push(L.prioIndexDrop(fi(drop)));
  }
  const pos = data.positions;
  if (pos) {
    const fallen = pos.declined.length;
    if (fallen > 0) {
      const worst = pos.declined[0];
      const tail = worst.position != null ? L.tailNow(worst.position) : L.notFoundTail;
      priorities.push(L.prioKeywordsLost(fi(fallen), worst.keyword, tail));
    }
  }
  const audit = data.audit;
  if (audit) {
    const critical = audit.topIssues.filter(i => i.severity === "critical");
    if (critical.length) priorities.push(L.prioAudit(fi(critical[0].count), critical[0].code.replace(/_/g, " ")));
  }
  const bl = data.backlinks;
  if (bl && bl.lostCount > 0) priorities.push(L.prioBacklinks(fi(bl.lostCount), providerLabel(bl.provider)));
  if (data.uptime?.incidents.length) {
    const last = data.uptime.incidents[0];
    priorities.push(L.prioUptime(fi(data.uptime.incidents.length), fmtDate(last.startedAt), last.cause));
  }
  parts.priority = priorities[0] ?? null;
  parts.priorities = priorities;
  return parts;
}

/**
 * The next-steps section, derived the same way: every step names a number from the period.
 * An empty list returns [] and the section is not rendered.
 */
export function buildNextSteps(data: ReportData, L: ReportTpl = REPORT_L.en, fi: (n: number) => string = REPORT_FMT_INT.en): string[] {
  const steps: string[] = [];
  const pos = data.positions;
  if (pos) {
    for (const m of pos.declined.slice(0, 3)) {
      const from = m.prevPosition != null ? `#${m.prevPosition}` : L.trackedWord;
      const to = m.position != null ? `#${m.position}` : L.notFound;
      steps.push(L.stepRecover(m.keyword, m.location ? ` (${m.location})` : "", from, to));
    }
  }
  const ix = data.indexing;
  if (ix?.latest && ix.latest.notIndexed > 0) {
    steps.push(L.stepInspect(fi(ix.latest.notIndexed)));
  }
  const audit = data.audit;
  if (audit) {
    for (const issue of audit.topIssues.filter(i => i.severity === "critical").slice(0, 2)) {
      steps.push(L.stepFix(issue.code.replace(/_/g, " "), fi(issue.count)));
    }
  }
  const q = data.queries;
  if (q) {
    const rising = q.rows.filter(r => (r.delta ?? 0) > 0).sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))[0];
    if (rising) steps.push(L.stepDoubleDown(rising.key, fi(rising.delta ?? 0)));
  }
  return steps.slice(0, 6);
}

// ─── markdown (operator notes) → safe HTML ────────────────────────────────────

/**
 * A deliberately small subset: paragraphs, ## / ### headings, - lists, **bold**, *italic*,
 * [text](https://…) links. The text is HTML-escaped FIRST and only then do the markers
 * turn into tags, so nothing a client pastes into "What we did" can ever become markup.
 */
export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let inList = false;
  const closeList = () => { if (inList) { out.push("</ul>"); inList = false; } };

  const inline = (s: string): string => escapeHtml(s)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener noreferrer nofollow" target="_blank">$1</a>');

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { closeList(); continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      closeList();
      const level = h[1].length + 1; // ## → h3: the section already owns h2
      out.push(`<h${level}>${inline(h[2])}</h${level}>`);
      continue;
    }
    if (/^[-*•]\s+/.test(line)) {
      if (!inList) { closeList(); out.push("<ul>"); inList = true; }
      out.push(`<li>${inline(line.replace(/^[-*•]\s+/, ""))}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  return out.join("\n");
}

// ─── the clicks chart (inline SVG, no JS) ─────────────────────────────────────

/** Column chart of daily clicks. Pure string building — deterministic, printable, scriptless. */
export function clicksSvg(points: { date: string; clicks: number }[], accent: string, width = 640, height = 140, L: ReportTpl = REPORT_L.en, fi: (n: number) => string = REPORT_FMT_INT.en): string {
  if (!points.length) return "";
  const pad = { top: 8, right: 4, bottom: 18, left: 4 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...points.map(p => p.clicks));
  const step = points.length > 1 ? innerW / (points.length - 1) : innerW;
  const barW = Math.max(1.5, Math.min(18, step * 0.62));
  const x = (i: number) => pad.left + (points.length > 1 ? i * step : innerW / 2);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;

  const bars = points.map((p, i) => {
    const top = y(p.clicks);
    const h = pad.top + innerH - top;
    if (p.clicks <= 0) {
      return `<line x1="${(x(i) - barW / 2).toFixed(1)}" y1="${(pad.top + innerH).toFixed(1)}" x2="${(x(i) + barW / 2).toFixed(1)}" y2="${(pad.top + innerH).toFixed(1)}" stroke="#c8ccd4" stroke-width="2" stroke-linecap="round"/>`;
    }
    return `<rect x="${(x(i) - barW / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="1.5" fill="${accent}"><title>${escapeHtml(L.svgClickTitle(p.date, fi(p.clicks)))}</title></rect>`;
  }).join("");
  const labelEvery = Math.ceil(points.length / 8);
  const labels = points
    .map((p, i) => i % labelEvery === 0 || i === points.length - 1
      ? `<text x="${x(i).toFixed(1)}" y="${(height - 5).toFixed(1)}" font-size="9" fill="#8a8f98" text-anchor="middle">${escapeHtml(p.date.slice(5))}</text>`
      : "")
    .join("");
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${escapeHtml(L.dailyClicks)}" xmlns="http://www.w3.org/2000/svg">${bars}${labels}</svg>`;
}

// ─── client-facing language ───────────────────────────────────────────────────
//
// The client report speaks in results and plain words: leads, calls, visitors. Every
// comparison names what it compares with ("from October", "from November 2025"), and the
// SEO vocabulary (CTR, impressions, average position, indexing) stays out of it.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Names for "this period", "the period before" and "a year ago", from the report window. */
export interface PeriodNames { current: string; previous: string; yearAgo: string; previousShort: string; yearAgoShort: string }

export function periodNames(data: ReportData): PeriodNames {
  if (data.monthLabel) {
    const from = new Date(`${data.window.from.slice(0, 10)}T00:00:00Z`);
    const m = from.getUTCMonth(), y = from.getUTCFullYear();
    const prevM = (m + 11) % 12;
    return {
      current: MONTHS[m],
      previous: MONTHS[prevM],
      yearAgo: `${MONTHS[m]} ${y - 1}`,
      previousShort: MONTHS[prevM].slice(0, 3),
      yearAgoShort: `${MONTHS[m].slice(0, 3)} ${y - 1}`,
    };
  }
  const days = data.window.days;
  return {
    current: `The last ${days} days`,
    previous: `the ${days} days before`,
    yearAgo: "the same time last year",
    previousShort: `prior ${days}d`,
    yearAgoShort: "last year",
  };
}

/** "up 18% from October", "down 4% from October", "about the same as October"; null with no baseline. */
export function changePhrase(cur: number, prev: number | null | undefined, against: string): string | null {
  if (prev == null || prev <= 0) return null;
  const pct = Math.round((cur - prev) / prev * 100);
  if (Math.abs(pct) < 3) return `about the same as ${against}`;
  return `${pct > 0 ? "up" : "down"} ${Math.abs(pct)}% from ${against}`;
}

const fmtN = (n: number) => REPORT_FMT_INT.en(Math.round(n));
const plural = (n: number, one: string, many: string) => `${fmtN(n)} ${n === 1 ? one : many}`;

/** "generate_lead" → "Generate lead". */
export function eventLabel(name: string): string {
  const t = name.replace(/[_-]+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : name;
}

/**
 * The plain-English opening paragraph: results first, one comparison per number, the best
 * keyword win last. Deterministic, so the operator can read the draft before it is sent and
 * a scheduled send says exactly what the preview said.
 */
export function buildClientSummary(data: ReportData): string {
  const n = periodNames(data);
  const sentences: string[] = [];
  const both = (cur: number, prev?: number | null, yoy?: number | null) =>
    [changePhrase(cur, prev, n.previous), changePhrase(cur, yoy, n.yearAgo)].filter(Boolean).join(" and ");
  const subject = `${n.current} brought`;

  if (data.leads && data.leads.current.total > 0) {
    const l = data.leads;
    const cmp = both(l.current.total, l.previous?.total, l.yearAgo?.total);
    sentences.push(`${subject} ${plural(l.current.total, "lead", "leads")} through the website${cmp ? `, ${cmp}` : ""}.`);
  }
  const g = data.gbp;
  if (g && (g.current.calls + g.current.directions + g.current.websiteClicks) > 0) {
    const bits = [
      g.current.calls ? plural(g.current.calls, "call", "calls") : "",
      g.current.directions ? plural(g.current.directions, "request for directions", "requests for directions") : "",
      g.current.websiteClicks ? plural(g.current.websiteClicks, "visit to the website", "visits to the website") : "",
    ].filter(Boolean);
    const list = bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0];
    const cmp = changePhrase(g.current.calls, g.previous?.calls, n.previous);
    sentences.push(`The Google Business Profile produced ${list}${cmp && g.current.calls ? ` (calls ${cmp})` : ""}.`);
  }
  const t = data.traffic;
  if (t && t.current.clicks > 0) {
    const cmp = both(t.current.clicks, t.previous?.clicks, t.yearAgo?.clicks);
    sentences.push(`Google search sent ${plural(t.current.clicks, "visitor", "visitors")} to the website${cmp ? `, ${cmp}` : ""}.`);
  }
  const win = bestKeywordWin(data);
  if (win) sentences.push(win);
  if (!sentences.length) return "";
  // Anchor the paragraph to the period when it does not open with "<period> brought…".
  if (!sentences[0].startsWith(subject)) {
    sentences[0] = `In ${data.monthLabel ? n.current : n.current.toLowerCase()}, ${sentences[0][0].toLowerCase()}${sentences[0].slice(1)}`;
  }
  return sentences.join(" ");
}

/** The single best ranking story of the period, or null. */
function bestKeywordWin(data: ReportData): string | null {
  const r = data.positions?.ranking;
  if (r?.length) {
    // Only climbs with a known starting point; a keyword first checked this month has no story yet.
    // Reaching the top 3 beats a bigger jump lower down; then the biggest jump wins.
    const climbed = r
      .filter(k => k.startChecked !== false && k.position != null && k.position <= 10 && (k.startPosition == null || k.startPosition > k.position))
      .map(k => ({ ...k, gain: (k.startPosition ?? 101) - (k.position ?? 0), top3: (k.position ?? 99) <= 3 && (k.startPosition == null || k.startPosition > 3) }))
      .sort((a, b) => Number(b.top3) - Number(a.top3) || b.gain - a.gain);
    const best = climbed[0];
    if (best) {
      const from = best.startPosition == null ? "from outside the top 100" : `from #${best.startPosition}`;
      return `“${best.keyword}” moved up to #${best.position} on Google, ${from}.`;
    }
  }
  const q = data.queries?.rows.filter(x => (x.delta ?? 0) > 0).sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0))[0];
  if (q) return `The biggest gain came from people searching “${q.key}” (${fmtN(q.delta ?? 0)} more visitors).`;
  return null;
}

/** Problems for the operator only: never part of what is sent. */
export function buildInternalNotes(data: ReportData): string[] {
  const s = buildSummary(data);
  const steps = buildNextSteps(data);
  return [...new Set([...(s.priorities ?? []), ...steps])];
}

function arrowChange(cur: number, prev: number | null | undefined, label: string): string {
  if (prev == null || prev <= 0) return `<div class="cmp muted">No ${escapeHtml(label)} data</div>`;
  const pct = Math.round((cur - prev) / prev * 100);
  const cls = Math.abs(pct) < 3 ? "flat" : pct > 0 ? "up" : "down";
  const sym = cls === "flat" ? "→" : pct > 0 ? "▲" : "▼";
  const txt = cls === "flat" ? "same as" : `${Math.abs(pct)}% vs`;
  return `<div class="cmp ${cls}"><span class="sym">${sym}</span> ${txt} ${escapeHtml(label)}</div>`;
}

function resultCard(label: string, value: number, prev: number | null | undefined, yoy: number | null | undefined, n: PeriodNames, sub?: string): string {
  return `<div class="card">
  <div class="card-l">${escapeHtml(label)}</div>
  <div class="card-v">${fmtN(value)}</div>
  ${arrowChange(value, prev, n.previousShort)}
  ${arrowChange(value, yoy, n.yearAgoShort)}
  ${sub ? `<div class="card-sub">${escapeHtml(sub)}</div>` : ""}
</div>`;
}

function renderClientSummary(data: ReportData, text: string): string {
  const n = periodNames(data);
  const cards: string[] = [];
  const l = data.leads;
  if (l) {
    const top = l.byEvent.slice(0, 3).map(e => `${eventLabel(e.name)} ${fmtN(e.count)}`).join(" · ");
    cards.push(resultCard("Leads from the website", l.current.total, l.previous?.total, l.yearAgo?.total, n, top || undefined));
  }
  const g = data.gbp;
  if (g) {
    cards.push(resultCard("Calls from Google", g.current.calls, g.previous?.calls, g.yearAgo?.calls, n));
    cards.push(resultCard("Direction requests", g.current.directions, g.previous?.directions, g.yearAgo?.directions, n));
  }
  const t = data.traffic;
  if (t) cards.push(resultCard("Visitors from Google search", t.current.clicks, t.previous?.clicks, t.yearAgo?.clicks, n));
  if (g) {
    cards.push(resultCard("Website clicks from your Google profile", g.current.websiteClicks, g.previous?.websiteClicks, g.yearAgo?.websiteClicks, n,
      g.current.views ? `Profile seen ${fmtN(g.current.views)} times` : undefined));
  }
  const para = text.trim()
    ? text.trim().split(/\n{2,}/).map(p => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("")
    : "";
  return `${para ? `<div class="brief">${para}</div>` : ""}${cards.length ? `<div class="cards">${cards.join("")}</div>` : ""}`;
}

/** Visitors per day, this period against the same days a year earlier (dashed). */
export function visitsSvg(cur: { date: string; clicks: number }[], yearAgo: { date: string; clicks: number }[] | undefined, accent: string, width = 680, height = 170): string {
  if (!cur.length) return "";
  const pad = { top: 10, right: 6, bottom: 22, left: 6 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const prev = yearAgo ?? [];
  const max = Math.max(1, ...cur.map(p => p.clicks), ...prev.map(p => p.clicks));
  const len = Math.max(cur.length, prev.length);
  const x = (i: number) => pad.left + (len > 1 ? (i / (len - 1)) * innerW : innerW / 2);
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const path = (pts: { clicks: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.clicks).toFixed(1)}`).join("");
  const area = `${path(cur)}L${x(cur.length - 1).toFixed(1)},${(pad.top + innerH).toFixed(1)}L${x(0).toFixed(1)},${(pad.top + innerH).toFixed(1)}Z`;
  const labelEvery = Math.max(1, Math.ceil(cur.length / 6));
  const labels = cur.map((p, i) => i % labelEvery === 0
    ? `<text x="${x(i).toFixed(1)}" y="${height - 6}" font-size="10" fill="#8a8f98" text-anchor="${i === 0 ? "start" : "middle"}">${escapeHtml(shortDay(p.date))}</text>` : "").join("");
  const grid = [0.5, 1].map(f => `<line x1="${pad.left}" x2="${width - pad.right}" y1="${y(max * f).toFixed(1)}" y2="${y(max * f).toFixed(1)}" stroke="#eceef1"/>`).join("");
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Visitors from Google per day" xmlns="http://www.w3.org/2000/svg">
${grid}<path d="${area}" fill="${accent}" fill-opacity="0.10"/>
${prev.length ? `<path d="${path(prev)}" fill="none" stroke="#a3a8b0" stroke-width="1.5" stroke-dasharray="4 3"/>` : ""}
<path d="${path(cur)}" fill="none" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>${labels}</svg>`;
}

function shortDay(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return `${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}`;
}

function renderVisits(data: ReportData, accent: string): string {
  const t = data.traffic!;
  const n = periodNames(data);
  const cmp = (cur: number, prev?: number | null, yoy?: number | null) =>
    [changePhrase(cur, prev, n.previous), changePhrase(cur, yoy, n.yearAgo)].filter(Boolean).join(", ");
  const fact = (value: number, label: string, note: string) =>
    `<div class="fact"><b>${fmtN(value)}</b> ${escapeHtml(label)}${note ? `<span>${escapeHtml(note)}</span>` : ""}</div>`;
  const facts = `<div class="facts">${fact(t.current.clicks, "visitors from Google search", cmp(t.current.clicks, t.previous?.clicks, t.yearAgo?.clicks))}${fact(t.current.impressions, "times the site appeared in Google results", cmp(t.current.impressions, t.previous?.impressions, t.yearAgo?.impressions))}</div>`;
  const yearAgoName = n.yearAgo[0].toUpperCase() + n.yearAgo.slice(1);
  const legend = `<div class="legend"><span><i style="background:${accent}"></i>${escapeHtml(n.current)}</span>${t.yearAgoSeries?.length ? `<span><i class="dash"></i>${escapeHtml(yearAgoName)}</span>` : ""}</div>`;
  return `${facts}${visitsSvg(t.series, t.yearAgoSeries, accent)}${legend}`;
}

function changeCell(delta: number | null, isNew: boolean): string {
  if (isNew) return `<span class="up">New</span>`;
  if (delta == null || delta === 0) return `<span class="muted">—</span>`;
  return delta > 0 ? `<span class="up">▲ ${fmtN(delta)}</span>` : `<span class="down">▼ ${fmtN(Math.abs(delta))}</span>`;
}

function renderSearches(rows: { key: string; clicks: number; delta: number | null; prevClicks: number | null }[], keyHeader: string, n: PeriodNames, isPath = false): string {
  const list = rows.filter(r => r.clicks > 0).slice(0, 10);
  if (!list.length) return "";
  const body = list.map(r => `<tr><td>${escapeHtml(isPath ? pathOf(r.key) : r.key)}</td><td class="num">${fmtN(r.clicks)}</td><td class="num">${changeCell(r.delta, r.prevClicks === 0)}</td></tr>`).join("");
  return `<table class="clean"><thead><tr><th>${escapeHtml(keyHeader)}</th><th class="num">Visitors</th><th class="num">vs ${escapeHtml(n.previous)}</th></tr></thead><tbody>${body}</tbody></table>`;
}

function pathOf(u: string): string {
  try { const url = new URL(u); return url.pathname === "/" ? "Home page" : decodeURIComponent(url.pathname); } catch { return u; }
}

function renderRankings(data: ReportData, n: PeriodNames, ctx: Ctx): string {
  const p = data.positions!;
  const r = p.ranking;
  if (!r) return renderPositions(data, ctx); // snapshot from before the ranking list existed
  const checked = r.filter(k => k.position != null || k.startPosition != null);
  if (!checked.length) return "";
  const page1 = r.filter(k => k.position != null && k.position <= 10).length;
  const page1Start = r.filter(k => k.startChecked !== false && k.startPosition != null && k.startPosition <= 10).length;
  const top3 = r.filter(k => k.position != null && k.position <= 3).length;
  const startWord = data.monthLabel ? `the start of ${n.current}` : "the start of the period";
  const lead = `<div class="facts"><div class="fact"><b>${fmtN(page1)}</b> of ${fmtN(r.length)} tracked keywords on page 1 of Google<span>${page1Start !== page1 ? `${fmtN(page1Start)} at ${escapeHtml(startWord)}` : `same as at ${escapeHtml(startWord)}`}</span></div><div class="fact"><b>${fmtN(top3)}</b> in the top 3</div></div>`;
  const sorted = [...r].sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || a.keyword.localeCompare(b.keyword)).slice(0, 25);
  const pos = (v: number | null) => v == null ? `<span class="muted">Not in top 100</span>` : `#${v}`;
  const startCell = (k: { startPosition: number | null; startChecked?: boolean }) =>
    k.startChecked === false ? `<span class="muted">Not tracked yet</span>` : pos(k.startPosition);
  const move = (k: { position: number | null; startPosition: number | null; startChecked?: boolean }) => {
    if (k.startChecked === false) return k.position != null ? `<span class="muted">New</span>` : `<span class="muted">—</span>`;
    if (k.position == null && k.startPosition == null) return `<span class="muted">—</span>`;
    if (k.startPosition == null) return `<span class="up">New</span>`;
    if (k.position == null) return `<span class="down">Dropped</span>`;
    const d = k.startPosition - k.position;
    if (d === 0) return `<span class="muted">—</span>`;
    return d > 0 ? `<span class="up">▲ ${d}</span>` : `<span class="down">▼ ${Math.abs(d)}</span>`;
  };
  const body = sorted.map(k => `<tr><td>${escapeHtml(k.keyword)}${k.location ? ` <span class="muted">· ${escapeHtml(k.location)}</span>` : ""}</td><td class="num">${pos(k.position)}</td><td class="num">${startCell(k)}</td><td class="num">${move(k)}</td></tr>`).join("");
  return `${lead}<table class="clean"><thead><tr><th>Keyword</th><th class="num">Now</th><th class="num">At ${escapeHtml(data.monthLabel ? `start of ${n.current}` : "start")}</th><th class="num">Change</th></tr></thead><tbody>${body}</tbody></table>`;
}

// ─── CSS ──────────────────────────────────────────────────────────────────────

function css(accent: string): string {
  return `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; font: 15px/1.6 -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: #22262c; background: #f4f5f7; }
.wrap { max-width: 820px; margin: 24px auto; padding: 40px 48px 36px; background: #fff; border-radius: 14px; box-shadow: 0 1px 3px rgba(20,24,31,0.06); }
header.rpt { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding-bottom: 22px; border-bottom: 1px solid #e7e9ed; }
header.rpt img.logo { max-height: 52px; max-width: 200px; }
header.rpt .who { text-align: right; }
.eyebrow { font-size: 11.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: ${accent}; }
header.rpt h1 { font-size: 30px; line-height: 1.15; margin: 4px 0 4px; letter-spacing: -0.02em; }
.meta { color: #6b7280; font-size: 13px; }
.muted { color: #8b9098; }
.section { padding: 28px 0 6px; }
h2 { font-size: 19px; margin: 0 0 14px; letter-spacing: -0.01em; color: #15181d; }
h3, h4 { font-size: 15px; margin: 16px 0 6px; }
.brief p { font-size: 17px; line-height: 1.65; margin: 0 0 10px; color: #22262c; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-top: 18px; }
.card { border: 1px solid #e7e9ed; border-radius: 12px; padding: 14px 16px 12px; background: #fcfcfd; }
.card-l { font-size: 12.5px; color: #5c626b; font-weight: 600; }
.card-v { font-size: 34px; font-weight: 750; letter-spacing: -0.02em; line-height: 1.15; margin: 4px 0 6px; color: #15181d; }
.cmp { font-size: 12.5px; line-height: 1.5; }
.cmp .sym { font-size: 10px; }
.cmp.up, .up { color: #17803d; }
.cmp.down, .down { color: #b4232a; }
.cmp.flat { color: #6b7280; }
.cmp.muted { color: #a0a5ad; }
.card-sub { font-size: 12px; color: #6b7280; margin-top: 6px; border-top: 1px dashed #e7e9ed; padding-top: 6px; }
.facts { display: flex; flex-wrap: wrap; gap: 10px 36px; margin: 0 0 14px; }
.fact { font-size: 14.5px; color: #3a3f46; }
.fact b { font-size: 24px; color: #15181d; letter-spacing: -0.01em; margin-right: 4px; }
.fact span { display: block; font-size: 12.5px; color: #6b7280; }
.legend { display: flex; gap: 18px; font-size: 12px; color: #6b7280; margin-top: 4px; }
.legend i { display: inline-block; width: 14px; height: 3px; border-radius: 2px; vertical-align: 3px; margin-right: 6px; }
.legend i.dash { background: repeating-linear-gradient(90deg, #a3a8b0 0 4px, transparent 4px 7px); }
table { width: 100%; border-collapse: collapse; font-size: 14px; margin: 6px 0; }
th { text-align: left; font-weight: 600; font-size: 12px; color: #6b7280; border-bottom: 1px solid #e1e4e8; padding: 6px 10px 6px 0; }
td { border-bottom: 1px solid #f0f1f3; padding: 8px 10px 8px 0; vertical-align: top; }
td.num, th.num { text-align: right; white-space: nowrap; }
.delta-up { color: #17803d; font-weight: 600; }
.delta-down { color: #b4232a; font-weight: 600; }
.kpis { display: flex; gap: 12px; flex-wrap: wrap; margin: 10px 0; }
.kpi { flex: 1 1 130px; border: 1px solid #e7e9ed; border-radius: 10px; padding: 10px 12px; }
.kpi .v { font-size: 20px; font-weight: 700; }
.kpi .l { font-size: 11px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.03em; }
.nodata { display: inline-block; border: 1px dashed #c8ccd4; border-radius: 6px; color: #6b7280; font-size: 12px; padding: 4px 10px; }
.pill { display: inline-block; border-radius: 10px; font-size: 11px; font-weight: 600; padding: 2px 9px; vertical-align: 1px; }
.pill.critical { background: #fdecea; color: #b71c1c; }
.pill.warning { background: #fff4e0; color: #8d5b00; }
.pill.info { background: #e8f0fe; color: #1a56b8; }
.summary-lines p { margin: 4px 0; font-size: 14.5px; }
ul.steps { margin: 6px 0; padding-left: 20px; }
ul.steps li { margin: 4px 0; }
.notes ul { padding-left: 20px; } .notes li { margin: 4px 0; }
blockquote.review { border-left: 3px solid ${accent}; margin: 10px 0; padding: 2px 0 2px 12px; color: #3c4046; }
.stars { color: #e5a00d; letter-spacing: 1px; }
.internal { border: 1px solid #f0c36d; background: #fff8e6; border-radius: 12px; padding: 14px 18px; margin: 18px 0 0; font-size: 14px; }
.internal .tag { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #8d5b00; }
.internal ul { margin: 6px 0 0; padding-left: 18px; }
footer.rpt { border-top: 1px solid #e7e9ed; margin-top: 30px; padding-top: 14px; color: #6b7280; font-size: 12px; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
a { color: ${accent}; }
@page { size: A4; margin: 12mm 10mm; }
@media print {
  body { background: #fff; }
  .wrap { box-shadow: none; margin: 0; padding: 0; max-width: none; border-radius: 0; }
  .section { break-inside: avoid-page; }
  table, .cards { break-inside: avoid; }
}
`.trim();
}

// ─── section renderers ────────────────────────────────────────────────────────

/** What a section renderer needs: the language block and the number format that goes with it. */
interface Ctx { L: ReportTpl; fi: (n: number) => string }

function kpi(label: string, value: string, delta?: string): string {
  const d = delta ? `<div class="l" style="margin-top:2px">${escapeHtml(delta)}</div>` : "";
  return `<div class="kpi"><div class="v">${escapeHtml(value)}</div><div class="l">${escapeHtml(label)}</div>${d}</div>`;
}

function deltaSpan(delta: number | null, fi: (n: number) => string): string {
  if (delta == null || delta === 0) return "—";
  const cls = delta > 0 ? "delta-up" : "delta-down";
  return `<span class="${cls}">${signedOf(fi)(delta)}</span>`;
}

function noData(L: ReportTpl, text?: string): string {
  return `<span class="nodata">${escapeHtml(text ?? L.noData)}</span>`;
}


/** The Search Console dates a GSC section covers, when they differ from the header's period:
 *  GSC data lags ~2 days, so these sections end earlier — exactly like the dashboard (issue #27). */
export function searchDates(data: ReportData, L: ReportTpl = REPORT_L.en): string {
  const { searchFrom, searchTo, from, to } = data.window;
  if (!searchFrom || !searchTo || (searchFrom === from && searchTo === to)) return "";
  return `<p class="meta">${escapeHtml(L.gscDates(fmtDate(searchFrom), fmtDate(searchTo)))}</p>`;
}


function renderPositions(data: ReportData, ctx: Ctx): string {
  const { L, fi } = ctx;
  const p = data.positions!;
  const checkedLine = p.checked == null
    ? `<p class="meta">${escapeHtml(L.notCheckedYet)}</p>`
    : "";
  const kpis = [
    kpi(L.top3, fi(p.top3)),
    kpi(L.top10, fi(p.top10)),
  ].join("");
  const moveTable = (title: string, moves: { keyword: string; location: string; position: number | null; change: number | null; foundAt?: string | null }[]) => {
    if (!moves.length) return "";
    const rows = moves.map(m => `<tr><td>${escapeHtml(m.keyword)}${m.location ? ` <span class="meta">· ${escapeHtml(m.location)}</span>` : ""}${rankFoundHtml(m.foundAt, L)}</td><td class="num">${m.position == null ? "—" : `#${m.position}`}</td><td class="num">${deltaSpan(m.change, fi)}</td></tr>`).join("");
    return `<h4>${escapeHtml(title)}</h4><table><thead><tr><th>${escapeHtml(L.keyword)}</th><th class="num">${escapeHtml(L.positionCol)}</th><th class="num">${escapeHtml(L.change)}</th></tr></thead><tbody>${rows}</tbody></table>`;
  };
  return `${checkedLine}<div class="kpis">${kpis}</div>${moveTable(L.improved, p.improved)}${moveTable(L.declined, p.declined)}`;
}

function renderLocal(data: ReportData, { L, fi }: Ctx): string {
  const l = data.local!;
  const rows = l.keywords.map(k => `<tr><td>${escapeHtml(k.keyword)}${rankFoundHtml(k.foundAt, L)}</td><td>${escapeHtml(k.location)}</td><td class="num">${k.position == null ? "—" : `#${k.position}`}</td><td class="num">${k.localPack == null ? "—" : escapeHtml(L.inPack(k.localPack))}</td></tr>`).join("");
  const table = rows
    ? `<table><thead><tr><th>${escapeHtml(L.keyword)}</th><th>${escapeHtml(L.location)}</th><th class="num">${escapeHtml(L.organic)}</th><th class="num">${escapeHtml(L.mapPack)}</th></tr></thead><tbody>${rows}</tbody></table>`
    : noData(L, L.noLocalKw);
  const nap = l.nap
    ? `<h4>${escapeHtml(L.napStatus)}</h4><p>${l.nap.map(n => `<span class="pill ${n.status === "consistent" ? "info" : n.status === "mismatch" ? "warning" : ""}">${escapeHtml(n.status)}: ${fi(n.count)}</span>`).join(" ")}</p>`
    : "";
  return `${table}${nap}<p class="meta">${escapeHtml(L.inPackSummary(fi(l.inPack)))}</p>`;
}

function renderIndexing(data: ReportData, { L, fi }: Ctx): string {
  const ix = data.indexing!;
  const latest = ix.latest;
  if (!latest) return noData(L);
  const first = ix.first;
  const indexedDelta = first ? L.sinceDelta(latest.indexed - first.indexed >= 0 ? "+" : "−", fi(Math.abs(latest.indexed - first.indexed)), fmtDate(first.day)) : undefined;
  const kpis = [
    kpi(L.indexed, fi(latest.indexed), indexedDelta),
    kpi(L.notIndexed, fi(latest.notIndexed)),
    kpi(L.notInspected, fi(latest.unknown)),
    kpi(L.sitemapUrls, fi(latest.total)),
  ].join("");
  return `<div class="kpis">${kpis}</div><p class="meta">${escapeHtml(L.asOf(fmtDate(latest.day)))}</p>`;
}

function renderAudit(data: ReportData, { L, fi }: Ctx): string {
  const a = data.audit!;
  const kpis = [
    kpi(L.healthScore, a.healthScore == null ? "—" : `${fi(a.healthScore)}/100`),
    kpi(L.pagesCrawled, a.pages == null ? "—" : fi(a.pages)),
    kpi(L.pagesWithIssues, a.pagesWithIssues == null ? "—" : fi(a.pagesWithIssues)),
  ].join("");
  const issues = a.topIssues.length
    ? `<table><thead><tr><th>${escapeHtml(L.issue)}</th><th>${escapeHtml(L.severity)}</th><th class="num">${escapeHtml(L.pages)}</th></tr></thead><tbody>${a.topIssues.map(i => `<tr><td>${escapeHtml(i.code.replace(/_/g, " "))}</td><td><span class="pill ${i.severity}">${i.severity}</span></td><td class="num">${fi(i.count)}</td></tr>`).join("")}</tbody></table>`
    : noData(L, L.noIssues);
  const cwv = a.cwv.length
    ? `<h4>${escapeHtml(L.cwvTitle(fi(a.cwv.length)))}</h4><table><thead><tr><th>${escapeHtml(L.page)}</th><th class="num">${escapeHtml(L.lcp)}</th><th class="num">${escapeHtml(L.inp)}</th><th class="num">${escapeHtml(L.cls)}</th><th class="num">${escapeHtml(L.perf)}</th></tr></thead><tbody>${a.cwv.map(c => `<tr><td>${escapeHtml(shortUrl(c.url))}</td><td class="num">${c.lcp == null ? "—" : (c.lcp / 1000).toFixed(2)}</td><td class="num">${c.inp == null ? "—" : fi(c.inp)}</td><td class="num">${c.cls == null ? "—" : c.cls.toFixed(2)}</td><td class="num">${c.score == null ? "—" : fi(c.score)}</td></tr>`).join("")}</tbody></table>`
    : "";
  return `<div class="kpis">${kpis}</div><p class="meta">${escapeHtml(L.lastAudit(fmtDate(a.startedAt.slice(0, 10))))}</p>${issues}${cwv}`;
}

function shortUrl(u: string): string {
  try { const url = new URL(u); return url.pathname + (url.search ? url.search : "") || "/"; } catch { return u.slice(0, 60); }
}

function renderUptime(data: ReportData, { L, fi }: Ctx): string {
  const u = data.uptime!;
  const kpis = [
    kpi(L.uptime, u.uptimePct == null ? "—" : `${u.uptimePct.toFixed(2)}%`),
    kpi(L.incidents, fi(u.incidents.length)),
  ].join("");
  const incidents = u.incidents.length
    ? `<table><thead><tr><th>${escapeHtml(L.started)}</th><th>${escapeHtml(L.cause)}</th><th class="num">${escapeHtml(L.duration)}</th></tr></thead><tbody>${u.incidents.map(i => `<tr><td>${escapeHtml(fmtDate(i.startedAt))}</td><td>${escapeHtml(i.cause)}${i.detail ? ` <span class="meta">· ${escapeHtml(i.detail.slice(0, 80))}</span>` : ""}</td><td class="num">${i.durationMs == null ? escapeHtml(L.ongoing) : escapeHtml(L.minutes(Math.round(i.durationMs / 60000)))}</td></tr>`).join("")}</tbody></table>`
    : `<p>${escapeHtml(L.noIncidents)}</p>`;
  return `<div class="kpis">${kpis}</div><p class="meta">${escapeHtml(L.monitoredUrl(u.url))}</p>${incidents}`;
}

function renderBacklinks(data: ReportData, { L, fi }: Ctx): string {
  const b = data.backlinks!;
  const kpis = [
    kpi(L.newLinks, fi(b.newCount)),
    kpi(L.lostLinks, fi(b.lostCount)),
    // Only for a provider that stores a per-link DR (issue #29): DataForSEO's rank is a different
    // metric and is not stored per link, so the KPI is left out instead of showing a dead "—".
    ...(b.drLabel ? [kpi(L.avgDrNew(b.drLabel), b.avgDr == null ? "—" : b.avgDr.toFixed(1))] : []),
  ].join("");
  const drCol = b.drLabel ? `<th class="num">${escapeHtml(b.drLabel)}</th>` : "";
  const top = b.topNew.length
    ? `<table><thead><tr><th>${escapeHtml(L.newLinkFrom)}</th>${drCol}<th>${escapeHtml(L.anchor)}</th></tr></thead><tbody>${b.topNew.map(r => `<tr><td>${escapeHtml(r.domainFrom || r.urlFrom.slice(0, 60))}</td>${b.drLabel ? `<td class="num">${r.dr == null ? "—" : r.dr.toFixed(0)}</td>` : ""}<td>${escapeHtml(r.anchor.slice(0, 60)) || "—"}</td></tr>`).join("")}</tbody></table>`
    : "";
  const src = `<p class="meta">${escapeHtml(L.blSource(providerLabel(b.provider)))}</p>`;
  return `<div class="kpis">${kpis}</div>${src}${top}`;
}

function renderReviews(data: ReportData, { L, fi }: Ctx): string {
  const r = data.reviews!;
  const kpis = [
    kpi(L.newReviews, fi(r.count)),
    kpi(L.avgRating, r.avgRating == null ? "—" : L.ratingOf5(r.avgRating.toFixed(1))),
  ].join("");
  const latest = r.latest.length
    ? r.latest.map(rv => `<blockquote class="review"><div class="stars">${"★".repeat(Math.max(0, Math.min(5, rv.rating)))}${"☆".repeat(Math.max(0, 5 - rv.rating))}</div> <strong>${escapeHtml(rv.author || L.anonymous)}</strong> · ${escapeHtml(fmtDate(rv.createTime))}<br>${escapeHtml(rv.comment)}</blockquote>`).join("")
    : "";
  return `<div class="kpis">${kpis}</div>${latest}`;
}

// ─── the document ─────────────────────────────────────────────────────────────

export interface RenderInput {
  /** The opening paragraph as the operator edited it; empty or absent = the automatic draft. */
  summaryText?: string;
  /** Preview only: show the operator-only notes (problems, SEO to-dos). Never set for a sent report. */
  internal?: boolean;
  title: string;
  sections: ReportSectionId[];
  data: ReportData;
  branding?: ReportBranding | null;
  notes?: string;
  generatedAt?: string; // ISO — the snapshot moment; defaults to a fixed epoch only in tests
  lang?: ReportLang;    // issue #36 — the report's own language, "en" when unset
}

export function renderReportHTML(input: RenderInput): string {
  const b = { ...DEFAULT_BRANDING, ...(input.branding ?? {}) };
  const accent = b.accentColor || DEFAULT_BRANDING.accentColor;
  const d = input.data;
  const generated = input.generatedAt ?? new Date().toISOString();
  const lang: ReportLang = input.lang ?? "en";
  const L = REPORT_L[lang];
  const fi = REPORT_FMT_INT[lang];

  const notes = (input.notes ?? "").trim();
  const ctx: Ctx = { L, fi };

  const names = periodNames(d);
  const periodLine = d.monthLabel
    ? `${d.monthLabel}`
    : `${fmtDate(d.window.searchFrom ?? d.window.from)} – ${fmtDate(d.window.searchTo ?? d.window.to)}`;
  const header = `
<header class="rpt">
  <div>
    <div class="eyebrow">${escapeHtml(input.title)}</div>
    <h1>${escapeHtml(periodLine)}</h1>
    <div class="meta">${escapeHtml(d.siteDomain)}</div>
  </div>
  <div class="who">
    ${b.logoDataUrl && b.logoDataUrl.startsWith("data:") ? `<img class="logo" src="${b.logoDataUrl}" alt="${escapeHtml(b.companyName || L.logoAlt)}"/>` : ""}
    ${b.companyName ? `<div class="meta">${escapeHtml(b.companyName)}${b.website ? `<br><a href="${escapeHtml(b.website)}">${escapeHtml(b.website.replace(/^https?:\/\//, ""))}</a>` : ""}</div>` : ""}
  </div>
</header>`;

  const internalNotes = input.internal ? buildInternalNotes(d) : [];
  const internalBlock = input.internal
    ? `<div class="internal"><div class="tag">Only you see this · not sent to the client</div>${internalNotes.length
      ? `<ul>${internalNotes.map(x => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`
      : `<div>No problems found in the data for this period.</div>`}</div>`
    : "";

  const clientTitles: Partial<Record<ReportSectionId, string>> = {
    summary: d.monthLabel ? `${names.current} at a glance` : "At a glance",
    traffic: "Visitors from Google search",
    queries: "What people searched to find you",
    pages: "Pages people landed on",
    positions: "Keyword rankings",
    work_done: d.monthLabel ? `What we did in ${names.current}` : "What we did",
    reviews: "New reviews",
  };

  const bodies: string[] = [];
  for (const id of input.sections) {
    let body: string;
    switch (id) {
      case "summary": {
        const text = (input.summaryText ?? "").trim() || buildClientSummary(d);
        body = renderClientSummary(d, text);
        break;
      }
      case "traffic": body = d.traffic ? renderVisits(d, accent) : ""; break;
      case "queries": body = d.queries ? renderSearches(d.queries.rows, "Search", names) : ""; break;
      case "pages": body = d.pages ? renderSearches(d.pages.rows, "Page", names, true) : ""; break;
      case "positions": body = d.positions ? renderRankings(d, names, ctx) : ""; break;
      case "local_positions": body = d.local ? renderLocal(d, ctx) : ""; break;
      case "indexing": body = d.indexing ? renderIndexing(d, ctx) : ""; break;
      case "audit": body = d.audit ? renderAudit(d, ctx) : ""; break;
      case "uptime": body = d.uptime ? renderUptime(d, ctx) : ""; break;
      case "backlinks": body = d.backlinks ? renderBacklinks(d, ctx) : ""; break;
      case "reviews": body = d.reviews ? renderReviews(d, ctx) : ""; break;
      case "work_done": body = notes ? `<div class="notes">${markdownToHtml(notes)}</div>` : ""; break;
      // SEO to-dos derived from problems: operator-only, shown in the internal box instead.
      case "next_steps": body = ""; break;
      default: body = "";
    }
    if (!body) continue; // a section with nothing to say is left out, not shown as "no data"
    bodies.push(`<section class="section"><h2>${escapeHtml(clientTitles[id] ?? L.sectionTitles[id])}</h2>${body}</section>`);
  }

  const poweredBy = b.showPoweredBy
    ? L.madeWith('GSC Gets')
    : "";
  const footer = `
<footer class="rpt">
  <div>${escapeHtml(b.footer)}</div>
  <div>${poweredBy}${poweredBy ? " · " : ""}${escapeHtml(L.generatedAt(fmtDate(generated)))}</div>
</footer>`;

  return `<!doctype html>
<html lang="${REPORT_HTML_LANG[lang]}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(input.title)} — ${escapeHtml(d.siteDomain)}</title>
<style>${css(accent)}</style>
</head>
<body>
<div class="wrap">
${header}
${internalBlock}
${bodies.join("\n")}
${footer}
</div>
</body>
</html>`;
}
