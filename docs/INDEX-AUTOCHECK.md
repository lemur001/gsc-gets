# Automatic index checks (Google URL Inspection)

The site's **Indexing → Automatic index checks** tab and the scheduler in `src/lib/indexing/`
spend the **free** Google URL Inspection API quota instead of paid services (XMLRiver and
others). The "check selected URLs" button is still there; it now has an autopilot.

## How the quota works

- **2,000 checks per day per property** and 600 per minute are Google's limits.
- The day resets **at midnight Pacific Time** (`America/Los_Angeles`). In UTC that is 07:00 in
  summer (PDT, UTC-7) and 08:00 in winter (PST, UTC-8).
- We are stricter than Google per minute: no more than **60 checks per minute** (pause ≥ 1 s),
  10 times below the limit.
- All three paths (the automatic check, the manual button on the Indexing tab, and the MCP tool
  `inspect_url`) spend **the same quota**, so they write to one journal, `InspectionQuota`
  (`property` = `Site.siteId`, `day` = the Pacific day). The "Today: used/2000" counter grows
  from all three.
- The **auto-check budget** (0..1800, default 1000) is the share of the daily quota the
  scheduler may spend on its own. Manual checks are not limited by the budget: a person chose
  those URLs, so we check them. But once Google has already answered 429 today, the manual path
  immediately says "quota exhausted until midnight PT" instead of sending a hundred requests
  that would each return 429.
- Each quota error sets `exhaustedAt` in the journal; until Pacific midnight all paths quietly
  stop trying.

## Priority queue

The scheduler ticks every 10 minutes and, for each site with auto-check enabled, takes a batch
of `ceil(remaining budget / 10-minute slots left until PT midnight)`, but no more than 100 per
tick. The quota is spread across the day, so a page that dropped out is found within the day
rather than a day later. Sites of one owner are visited round-robin, so one site with 5,000
URLs does not eat every tick. URL order:

1. **new**: never checked; the freshest (`firstSeenAt`) first.
2. **changed**: the inventory saw `added/changed/restored`, and the last check is older than
   that change.
3. **not_indexed**: due for a recheck (`googleNextCheck` has arrived), previous status "not
   indexed" (every 3 days by default).
4. **stale_indexed**: due for a recheck, previous status "indexed" (every 14 days by default).

URLs whose inventory status is not `active` (gone from the sitemap) are not checked. A
deterministic jitter of ±10% based on the URL hash is added to each recheck date, so a thousand
URLs checked on one day do not all return to the queue on the same day. An API error postpones
the recheck by a day.

## What a check writes

In `SitemapUrl`: `googleStatus` (= coverageState ?? verdict), `googleCoverage`,
`googleReason`, `googleChecked`, `googleVerdict`, `googleLastCrawl`, `googleCanonical` (only
if it differs from the URL itself), `googleNextCheck`. In `PageInspection`: the latest status
(the tab reads it). In `PageInspectionHistory`: a row **only when the status changes** (one per
URL per day, UTC day). This is the "when the page entered/left" feed, and the drop-out alert is
computed from it.

## Drop-out alert

A URL changed status from "indexed" to "not indexed" and has clicks in the last 28 days
(`DailyMetric`, `searchType = "web"`) → one message per day per site, using the templates
`indexLossTitle` / `indexLossMsg` (language from the alert settings), up to 10 lines of
"URL - reason - clicks", then "and N more". Deduplicated through `AlertEvent`
(`type: "index_loss"`, `dedupeKey: index_loss:<siteId>:<UTC-day>`), delivered by `notifyUser`
with the `index` event (Telegram/Slack, or any connected channel that has the "Indexing" event
enabled).

## Coverage by day

Once a day (the first tick after 00:00 UTC) the scheduler writes `IndexCoverageDaily` from the
active URLs: how many are indexed / not indexed / unknown, and the reasons for non-indexing.
The panel shows a stacked 90-day chart.

## Why "indexed" is decided from strings

The API returns `verdict` (PASS/NEUTRAL/…) and `coverageState` ("Submitted and indexed",
"Crawled - currently not indexed", …). The mapping table is `isIndexedCoverage` in
`src/lib/indexing/queue.ts`: `PASS` and the two "indexed" strings → yes; the list of "not
indexed" strings ("Duplicate…" by prefix) → no; **everything else → "unknown"**, not zero and
not a guess. Unchecked URLs count as "unknown", not "not indexed".

## When paid checkers are still needed

- **The site is not in Search Console.** URL Inspection works only with a verified property and
  only from an account with access. For other people's sites, XMLRiver and the like are still
  the option.
- **More than 2,000 URLs per day for one property.** The quota cannot be bought; a large site
  will be checked over several days (the queue survives this, since priorities and recheck
  dates are kept).
- **You need specific URLs checked quickly, out of queue.** The manual button and `inspect_url`
  spend the same quota, so a paid service stays paid here and the free one is no faster.

## An honest limitation

URL Inspection **reports what Google knows, but does not request indexing**. A check does not
speed up a page's entry into the index. For submitting URLs, IndexNow (Bing/Yandex) remains.
"Check" and "submit" are different actions, and the Indexing tab keeps them separate.

## Setup

Site → Indexing tab → the "Automatic index checks" card: the switch, the daily budget
(0..1800), recheck intervals (indexed / not indexed, in days), and the drop-out alert. The
"Check a batch now" button runs the same queue manually (limit 200 at a time, spends quota, and
the spend is recorded in `auto`). MCP: `get_index_coverage` gives queue status, quota, coverage
and drop-outs; `inspect_url` is a live check of up to 10 URLs.

If the tables are missing (`InspectionQuota`/`IndexCoverageDaily` and the new `SitemapUrl`
columns), the panel asks you to run `npx prisma db push`, and the scheduler stays off until
restart. There are no migrations; deploy is always through `prisma db push`.
