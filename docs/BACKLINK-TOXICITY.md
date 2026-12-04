# Backlinks: toxicity, disavow, recovery

This module answers three questions about your **own** link profile (Backlinks v2,
`SiteBacklink`) that were not asked at all before: which donors are toxic for this site, what
to put in the Google Disavow file, and which lost link to win back first.

**Cost: free.** Classification is local math over rows that are already downloaded. The deep
check is HTTP requests from your server to the donors (network, but not money). The module
calls no paid APIs at all.

## The main trap: the site's own niche

The marker classifier treats casino, betting and adult as toxic, which is right for a generic
expired domain. For a **live site**, a casino anchor from a casino donor is a normal topical
link: the site itself may be a casino. So each site has
`Site.backlinkNiche = { ownNiche: ["gambling", …] }`, the codes of marker groups that are
**not** toxic for it:

- a niche entry matches a group code exactly (`"gambling_zh"`) or as a prefix before `_`
  (`"gambling"` covers `gambling_zh`, `gambling_id`, `gambling_generic`);
- signals from these groups are suppressed in donor titles/snippets and in anchors (the
  `anchor_` twins);
- everything else (pharma, adult, replicas, foreign scripts, hacked sites) is toxic as usual.

If no niche is set, the UI suggests one for the site: the marker groups found in the title and
description of the home page from the latest completed audit. This is a **suggestion, not
auto-apply**: the operator sees chips and saves them (`PUT /api/backlinks/toxicity/niche`).

Marker groups: `gambling_zh` (Chinese gambling), `gambling_id` (Indonesian),
`gambling_generic` (casino/slot/jackpot, words that legal businesses use too), `adult`,
`pharma`, `replica`, `essay_mill`.

## Donor signals and score

The verdict is written to **all rows of one donor**. DR, content-ness and anchors are
properties of the donor; a per-row recalculation would average a sitewide junk donor down to
"clean". Signals:

| signal | code | weight |
|---|---|---|
| markers in donor title / snippet / deep check | `<group>` | group weight (25-60) |
| markers in anchors | `anchor_<group>` | group weight +15, 20..60 |
| foreign script in title | `alien_script` | 25 (CJK 35) |
| foreign script in anchors | `anchor_alien_script` | 30 |
| sitewide junk: DR < 5 and ≥ 20 links | `sitewide_low_dr` | 40 |
| all links outside content (≥ 10) | `out_of_content` | 25 |
| parked domain by title | `donor_parked` | 45 |

The score is 0-100, the sum of weights: **≥ 60 → toxic, ≥ 25 → suspicious, otherwise clean**.
No anchor, no title and no structural signal → **unknown**, meaning "not checked", not "clean"
(`null ≠ 0`).

"Foreign script" is judged relative to the **site's own zone** (`isNativeScriptForZone`):
Chinese anchors on a Greek gambling site are a signal; on a `.cn` site they are native. Latin
script is never a signal.

### Over-optimization is a profile signal, not a donor signal

A share of exact commercial anchors (money words such as buy/price/order, in English and
Russian; not URLs and not the site's brand) above 30% with ≥ 10 anchors shows a banner in the
UI. It does not affect donor-level scores: "you have too many exact matches" and "this donor is
spam" are different diagnoses.

### Deep check

On button press, and only for `suspicious` donors: `safeFetch` of the donor's home page (up to
50 domains at a time, through the same `fetchDonorPage` as the placement check), title plus a
text fragment, checked against the same markers. Network, but not money.

## Run and alert

- `POST /api/backlinks/toxicity/run { siteId, limit? }` recalculates the site (`limit` is how
  many suspicious donors to deep-check, 0..50). A manual run sends no alerts.
- The scheduler (`src/lib/backlinks/scheduler.ts`) ticks hourly. A site is recalculated if it
  has rows with `toxCheckedAt = null` (including CSV import) or older than the last completed
  `SiteBacklinkSync`, that is, "new donors arrived".
- After a recalculation, if donors became `toxic` (were not toxic in the previous run), **one**
  notification `toxicNewTitle/toxicNewMsg` is sent (≤ 10 domains), with an `alert` event,
  deduplicated through `AlertEvent` (`type: "toxic_new"`, `dedupeKey: toxic:<siteId>:<UTC-day>`).
- The first run for a site is silent, otherwise the whole historical profile would arrive as
  one message.

## Disavow

`disavow` is **never set automatically**, only by an explicit operator PATCH
(`/api/backlinks/disavow`, choosing `ids[]` of rows, `domains[]` of donors, or "all toxic").
This extends the contract: `domains[]` and `allToxic` extend the `{ ids[], disavow, note? }`
form for bulk UI actions (there is no point sending hundreds of ids through the browser). The
semantics are the same.

`GET /api/backlinks/disavow?siteId=&mode=domain|urls` → `text/plain; charset=utf-8`,
`Content-Disposition: attachment; filename="disavow-<host>-<date>.txt"`:

```
# GSC Gets disavow file for example.com — generated 2026-11-02
# Upload: https://search.google.com/search-console/disavow-links
# toxic · pharma, anchor_adult · 14 links
domain:spam-donor.xyz
```

- the `domain:` level is the default, but only for donors where **all** profile links are
  marked; partially marked donors expand into individual URLs;
- `mode=urls` gives individual URLs everywhere (a switch in the UI);
- the reason comment comes from the operator's `disavowNote` or from the signal codes;
- an empty selection gives only the header (a valid file that clears a previous disavow).

The UI shows a mandatory warning: Google recommends disavow only for manual actions or clearly
bought/spam links, and a mistaken disavow turns off good links. The share view (for a guest by
token) does not show the Disavow tab at all: it is the operator's decision, not report
material.

## Recovery priority

A lost row is one with `apiLost`, or `checkStatus = "missing"`, or `checkTargetOk = false`, or
a donor event `rel_downgraded` (a switch from dofollow to nofollow/sponsored; it is the
**event** that counts, so that every nofollow link ever bought does not flood the table).

Score = `DR weight (apiDr/100, minimum 0.05) × (dofollow ? 1 : 0.3) × (apiContent ? 1 : 0.5)
× (1 + log10(1 + clicks to urlTo over 28 days)) × freshness (≤30d is 1, ≤90d is 0.6, older is
0.3, unknown is 0.6) × (favorite ? 1.5 : 1)`.

Action types: `page_alive_link_removed` (the page is alive, the link is gone: write to the
webmaster) · `page_dead` (404/dead: ask to restore it or redirect) · `nofollowed` ·
`retargeted` (points to the wrong page) · `unknown` (Ahrefs says "lost" but we have not
checked: check first).

## Routes and permissions

| route | permission |
|---|---|
| `GET /api/backlinks/toxicity?siteId=` | read (+ share token, read-only) |
| `POST /api/backlinks/toxicity/run` | act (network during deep check, free) |
| `PUT /api/backlinks/toxicity/niche` | act |
| `GET /api/backlinks/disavow?siteId=&mode=` | read, owner only |
| `PATCH /api/backlinks/disavow` | act |
| `GET /api/backlinks/recovery?siteId=` | read (+ share token) |

MCP: `get_backlink_toxicity` (local), `get_disavow_file` (local, the file text). There is
deliberately no "mark disavow" tool.

## Code

- `src/lib/backlinks/toxicity.ts`: pure classification (niche, markers, script, structure,
  over-optimization); tests in `toxicity.test.ts`;
- `src/lib/backlinks/disavow.ts`: pure file builder; tests in `disavow.test.ts`;
- `src/lib/backlinks/recovery.ts`: pure loss scoring and action types; tests in
  `recovery.test.ts`;
- `src/lib/backlinks/store.ts`: the run, niche (+ suggestion from the audit), file, recovery
  table, `toxic_new` alert;
- `src/lib/backlinks/scheduler.ts`: the hourly tick;
- UI: tabs inside `BacklinkProfile.tsx`, components in `src/components/backlinks/`.

Missing tables do not break routes: the answer is `{ notMigrated: true }` with a hint to run
`npx prisma db push`.
