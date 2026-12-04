# Architecture

This document explains how GSC Gets is put together: how it runs and is deployed, how sign-in and
team access work, how background work runs without a queue broker, the data model, the LLM client,
the Bing/Yandex integration, the MCP server, the Site Audit crawler, notifications and shared
dashboards. It's aimed at contributors who want to change or extend the code, not at end users
(see the main [README](../README.md) for that).

## 1. Runtime model

GSC Gets is a single Next.js 16 (App Router) application running as one Node process. There is no
separate backend service: every server-side operation is a Next.js **Route Handler** under
`src/app/api/**`, and the pages under `src/app/**` call those routes. Persistence is a single
**SQLite** file (via Prisma 7 + `@prisma/adapter-better-sqlite3`).

**Deployment.** There are three supported ways to run it:

- **Docker** — `Dockerfile` + `docker-entrypoint.sh`, with `compose.yaml` for a single host. The
  database lives at `/data/prod.db` on a volume. On start the entrypoint generates and stores a
  `NEXTAUTH_SECRET` on the volume if none is set, runs `prisma db push`, creates the owner account
  from `OWNER_EMAIL`/`OWNER_PASSWORD` if the instance has none yet, then starts `next start`.
- **Railway** (the default hosted option) — `.railway/railway.ts` defines one service built from
  the Dockerfile with a volume at `/data`, kept at one replica because SQLite is a single file. The
  same entrypoint runs; on Railway it refuses to start without a volume, a public domain, or
  `OWNER_EMAIL` + `OWNER_PASSWORD`.
- **Plain Node** — `npm start` runs `scripts/start.mjs`, which loads `.env` and starts `next start`
  on `BIND_ADDR`/`PORT`.

Logs are the process output: `docker compose logs` or `railway logs`.

`DATABASE_URL` should be an **absolute** path. A relative path resolves against whatever directory
the process starts in, so a different working directory silently opens (or creates) a different
database. `src/lib/prisma.ts` falls back to `file:./data/prod.db` only as a last resort.

### 1.1 Identity: owner, members and Google

**Identity is not Google.** People sign in with email + password through NextAuth v4's Credentials
provider (bcrypt, JWT sessions, 30-day max age). The owner is created from the console or the
container environment by `scripts/create-owner.mjs` (`OWNER_EMAIL`/`OWNER_PASSWORD` on first
container boot, with `--if-missing`) and recovered with `scripts/set-password.mjs`.

Google OAuth exists to attach an `Account` row: the grant behind Search Console and Analytics reads.
The rules for the Google door live in `decideGoogleSignIn()` (`src/lib/googleSignIn.ts`), kept free
of Prisma and NextAuth so it can be unit-tested:

- **Empty instance, no owner.** Google sign-in may create the owner only if `GSCGETS_OWNER_EMAIL`
  lists that (verified) address. With neither an env-created owner nor `GSCGETS_OWNER_EMAIL`,
  Google sign-in is refused with reason `bootstrap_unconfigured`. It is never first-come,
  first-served. The entrypoint copies `OWNER_EMAIL` into `GSCGETS_OWNER_EMAIL` when the latter is
  unset.
- **Owner signed in.** Attaching or re-authorising a Google account is allowed (`link`).
- **Not signed in.** Only the owner's own, already-linked Google account can log in, and only while
  the owner has no password (`googleLoginOpen()`), or when the operator sets
  `GSCGETS_ALLOW_GOOGLE_LOGIN=true` after losing the password.

Members authenticate through the Credentials provider only, never Google, because an employee's
Google account carries their own Search Console properties and those must not enter someone else's
workspace. A member's password login also requires an active `Membership` row.

### 1.2 Workspace and roles

Every table is scoped by `userId`, and that means the owner. Team members do not own rows:
`getWorkspace()` in `src/lib/team/workspace.ts` resolves a request to
`{ ownerId, actorId, role, capabilities }`, and route handlers call `workspaceUserId(capability)`
instead of reading the session, so existing queries keep working while gaining an access rule. The
permission table lives in `src/lib/team/roles.ts`: pure, unit-tested, and importable by client
components to hide controls, though the server checks again. Two boundaries carry the design:
spending the owner's money needs the `spend` capability (admins by default), and anything that can
lock the owner out or expose credentials is owner-only (`manageSecrets`, `manageInstance`,
`manageAdmins`).

On top of the fixed table sits a per-member override layer: the owner may add or remove individual
capabilities on a `Membership` row (`capabilities` column, a sanitized `{ add, remove }` JSON
delta) within hard limits. `read` can never be revoked, owner-only capabilities can never be
granted, and `manageMembers` is not grantable below admin because member hierarchy is role-based.
The delta is re-sanitized against the current role on every read (`effectiveCapabilities`), so a
stale override after a role change degrades to a no-op. MCP tokens and the browser extension
resolve through the same effective capabilities. Ownership transfer is a separate owner-only action
(`POST /api/team/transfer`, `transferOwnership` in `src/lib/team/service.ts`) that swaps
`User.isOwner` to an active admin, re-points every membership row, and makes the previous owner an
admin.

Membership is read on every request rather than cached in the JWT. Sessions cannot be revoked, so a
cached role would keep a suspended member working until the token expired; one indexed lookup buys
immediate suspension. The owner is the user carrying `isOwner`; on instances that predate the
column, `workspaceOwner()` (`src/lib/team/owner.ts`) adopts the first user by id and writes the
flag back once.

### 1.3 Background work

Background work does **not** use a queue broker. Two patterns cover it:

- **In-process schedulers** — `src/instrumentation.ts` runs once at server start and starts every
  scheduler: Search Console sync, rank checks, alerts, Clarity, SERP Monitor, geo-grid presets,
  local SEO, Site Audit, uptime, indexing checks, backlink toxicity, DR, metrics warm-up, DataForSEO
  backlinks, client reports and backups. Each is a `setInterval`/`setTimeout` loop and is a no-op
  until its feature is configured.
- **Fire-and-forget jobs backed by a row** — a route creates a row (for example a `SiteAudit`, a
  SERP Monitor run, a `GridScan`), starts the work without awaiting it, and returns the id; the
  client polls. Long runs write `stage`, `progress`, `attempt` and `heartbeatAt` as they go.

This keeps deployment to "one process, one file database", at the cost that work in flight is
interrupted by a restart. Free work may be resumed: a Site Audit whose heartbeat is older than five
minutes is atomically claimed and restarted (see §6). Paid provider calls are not replayed
automatically, because an uncertain retry could bill the owner twice.

**Backups.** Scheduled backups (`src/lib/backup/`, `BackupRun`) take a consistent copy with
`VACUUM INTO` in a worker thread, verify it with `PRAGMA integrity_check`, optionally gzip and
encrypt it, apply local retention, and can upload to a pinned-host-key SFTP target.
`scripts/backup-sqlite.mjs` makes a standalone pre-update copy into the same `backups/` directory
under a different name prefix.

## 2. Data model

`prisma/schema.prisma` groups into these areas (main models only):

| Area | Models |
|---|---|
| Auth and team | `Account`, `Session`, `User`, `VerificationToken`, `Membership`, `McpLink`, `InstanceSetting` |
| GSC core | `Site`, `SitemapUrl`, `IndexingOperation`, `DailyMetric`, `QueryDaily`, `QueryPageDaily`, `PageInspection`, `PageInspectionHistory`, `InspectionQuota`, `IndexCoverageDaily`, `Annotation`, `SiteMove` |
| Rank and SERP | `TrackedKeyword`, `RankCheck`, `SerpProject`, `SerpKeyword`, `SerpRun`, `SerpSnapshot`, `SerpUrl`, `SerpHost`, `SerpChange`, `SerpProjectHost`, `SerpCapture`, `SerpCheckRun`, `SerpCheckItem` |
| Local SEO | `LocalProfile`, `LocalCitation`, `GbpPost`, `GbpReview`, `GridScan`, `GridPreset` |
| Links and domain metrics | `Backlink`, `SiteBacklink`, `SiteBacklinkEvent`, `SiteBacklinkSync`, `RefDomainRow`, `BacklinkSnapshot`, `DrCache`, `DrSnapshot`, `DomainMetricCache`, `KeywordMetricCache`, `KeywordVolumeHistory`, `CompetitorKeyword`, `TrafficCache`, `AdIntelCache` |
| Site health | `SiteAudit`, `SiteAuditPage`, `SiteScan`, `SiteHealth`, `UptimeMonitor`, `UptimeCheck`, `UptimeDaily`, `UptimeIncident`, `ServerLogImport` |
| Integrations | `ClaritySnapshot`, `EnginePortfolioCache`, `ContentGroup`, `TopicCluster` |
| Reports and context | `ClientReport`, `ClientReportRun`, `SiteContextSection`, `SiteKeyPage`, `SiteResearchLog` |
| Spending | `ProviderCall`, `ApiUsage`, `ProviderBalance` |
| Notifications and backups | `AlertEvent`, `PushSubscription`, `BackupRun` |

The schema also still contains tables for features that have been removed from the code (for
example `SeoJob`, `SeoHistory`, `GeoAudit`, `TrackedQuestion`/`AeoCheck`, the `Indexer*`,
`Rag*`, `ContentOperation*`, `SourceAuditRun`, `LinkWatch*`/`LinkMention`, `Outreach*`, `Drop*`,
`Pbn*` and `SeoBatch*` tables). The app does not write them (only the standalone
`scripts/rollup-logs.ts` still writes `IndexerDailyStat`); a few are still read, for example by MCP
tools that report stored rows or by `get_capabilities` counts.

Features added after the first schema read their tables with raw SQL inside `try/catch` and return
an empty result when the table is missing, so an instance that has not run `prisma db push` degrades
instead of crashing. `GET /api/system/schema` reads `sqlite_master` to tell a missing table from an
empty one and shows a banner naming the command to run.

Browser-held settings (API keys, provider/model choices, policies) are mirrored per user to
`User.seoSettings` by the invisible `SeoKeysSync` component through `/api/settings/seo-sync`:
restore missing keys on mount, push every 20s and on tab hide when changed. Server processes
(schedulers, MCP, share links) have no browser, so they read this mirror.

**`/api/dr`** serves Ahrefs Domain Rating behind a 7-day `DrCache`: up to 250 domains per request,
of which at most 60 are fetched fresh per call. New ratings need the user's free Ahrefs key; cached
rows serve without one. The UI must keep the "Domain Rating by Ahrefs" attribution wherever DR is
shown.

**Cannibalization** keeps its exact-query algorithm as the default (`lib/cannibalization/exact.ts`).
`mode=related` is an additive deterministic path in `lib/cannibalization/relatedIntent.ts`: it
builds candidate pairs through inverted indexes over normalized query tokens and observed ranking
URLs, then scores lexical similarity, URL overlap, competing-page share, position distance and
day-to-day dominant-URL changes, which avoids a portfolio-wide O(n²) scan. The result includes
review-only actions (`merge_review`, `differentiate`, `canonical_review`, `internal_linking`). It
calls no LLM or SERP provider and never performs those actions. CJK queries get character bigrams.

**Sitemap Inventory** (`src/lib/sitemap/`) is a layer on the existing `SitemapUrl` table. A sync
records source sitemap, raw/valid `lastmod`, first/last seen and a per-run change state while
keeping the indexing-status fields. Sitemap indexes are bounded to 50 children, depth 3 and 20,000
unique URLs; `.gz` bodies are decompressed. A failed root returns an error and a failed child makes
the run `partial`. Only a complete run advances negative evidence: the first miss becomes
`pending_missing`, the second consecutive complete miss becomes `missing`, and a partial run changes
no unseen rows. Page-metadata verification is a separate action capped at 50 URLs that stores a
SHA-256 fingerprint of normalized content and small response facts, never page content.

The "Audit from sitemap" option only sets `seedFromSitemap` on a normal `SiteAudit` run: active
inventory URLs augment the BFS frontier, and a seeded page with no observed internal inbound link is
reported as an orphan candidate.

**Competitor Crawler** (`src/lib/scanner/`, `/crawler`) scans one page of any domain through the
SSRF-safe fetcher and judges it with the shared audit rule registry, so a finding means the same as
in Site Audit. It also reads platform markers, the public `wp-json` user list, DNS (A/NS/MX) and
the robots/sitemap/llms.txt trio. Scans live in `SiteScan`, not `Site`, so a competitor scanned once
never enters portfolio counts, alerts or reports. Analytics, tag-manager, ads and heatmap
identifiers are extracted per scan and compared against the owner's earlier scans;
`fingerprintStrength()` separates identifiers tied to one account (strong) from ones shared by every
customer of a host (weak), and the UI never presents weak ones as a conclusion. Extraction is pure
and tested in `fingerprints.test.ts`.

## 3. LLM client and model selection

### 3.1 Multi-provider client (`src/lib/llm.ts`)

`fetchLLM()` (and `fetchLLMDetailed()`, which also returns the provider's error detail) is the
single call surface for text generation; `fetchLLMVision()` is the image counterpart. One signature
covers Anthropic, Z.AI, OpenAI, DeepSeek, Qwen, Gemini, OpenRouter, Cheaper Inference, Kimi, kie.ai,
Ollama and any custom OpenAI-compatible endpoint.

`temperature` is an optional trailing parameter and is omitted from the request body when
undefined. `supportsTemperature()` reports which targets reject an explicit temperature (OpenAI
gpt-5.x / o-series and kie pin sampling), and `clampTemp()` absorbs the range difference between
providers (Anthropic, Z.AI and Gemini cap at 1.0, the rest at 2.0).

Transient failures (429 rate limits, 408/5xx, network drops, timeouts) are retried; non-retryable
4xx (auth, malformed request, content policy) and quota-exhausted 429s fail immediately. A 429 puts
a shared cooldown on that key and halves its effective concurrency, so parallel callers on one key
back off together instead of each collecting its own 429. The per-call timeout defaults to 280s.

### 3.2 Who picks the model (`src/lib/seo/aiTasks.ts`, `keys.ts`, `models.ts`, `providerDefaults.ts`)

**Which task is running?** `AI_TASKS` in `aiTasks.ts` is the registry of AI tasks, each with a
default *tier* (`quality`/`balanced`/`cheap`, never a model id), and `PATH_TASKS` maps pages to the
tasks they run. The Settings screen builds its per-task table from this list. Currently the only
task is `utility` (small structured passes such as branded-keyword detection and the site setup
helper), and `PATH_TASKS` is empty.

**Which provider and model win?** `resolveTaskCreds()` in `keys.ts` walks
`seoTaskProvider_<task>` → `seoProvider` → `aiProvider` for the provider and the matching model
chain, and returns the winning level alongside the value (`providerFrom` / `modelFrom`) so the UI
can show where a setting came from. A model id saved for one provider is never sent to another.

**Which model id when nothing was chosen?** `providerDefaults.ts` holds one table of chat and
vision defaults per provider (deliberately the cheap tier) and `DEFAULT_AI_PROVIDER`. `custom` has
no default, because an arbitrary gateway's catalogue is unknowable and an invented id produces a
404 that looks like the user's server is broken. For Ollama, a local daemon gets no invented id;
Ollama Cloud gets the table's default.

**Ranking what the account offers.** `models.ts` ranks whatever `/v1/models` returned for the
user's key (newest generation first, then size tier, previews last); `defaultModel(list, tier)`
resolves a tier to an id from that ranking, and `resolveModel()` keeps a stored choice if the
account still offers it. Hard-coded ids are only the fallback for "no key, nothing to list".

## 4. Search engines (Google, Bing, Yandex)

Google is the primary, locally synced source (`DailyMetric` and the query tables). Bing and Yandex
are **live**: their credentials live browser-side (`seoKey_bing*` / `seoKey_yandex*`, mirrored to
`User.seoSettings`) and are resolved server-side by `src/lib/engineKeysServer.ts`, a mirror of the
client `resolveEngineKey` that honours per-site account selection. That server resolver is what
lets a guest share link and server-side jobs reach an engine without the owner's browser.

Two rendering surfaces:

- **Per-site view** (`src/components/EngineView.tsx`) replaces the GSC chart with a live Bing/Yandex
  view of one site: clicks/impressions/CTR/position with a previous-period comparison, sortable
  query/page tables with CSV, and engine-specific extras. It fetches through
  `/api/indexing/{bing,yandex}`, which accept either the owner's session or a
  `shareToken`+`siteId` (guest).
- **Portfolio view** (`/api/gsc/portfolio-engine`) enumerates the engine's own verified sites (Bing
  `GetUserSites`, Yandex hosts list) across every configured account and builds the same per-site
  payload shape as `/api/gsc/portfolio`. This powers the dashboard's engine tabs.

Reliability of the portfolio path:

- **Server-side cache**: the snapshot is stored in `EnginePortfolioCache`
  (`userId`+`engine`+`period`, raw-SQL upsert). Normal loads serve the cache; `?refresh=1` rebuilds
  from the live APIs.
- **Throttle handling**: engines return HTTP 200 with an empty body under load, which error-retry
  never catches. `fetchNonEmpty()` retries on an empty-but-OK payload, concurrency is kept at 3, and
  Bing calls `GetQueryStats` for an impression-weighted position only when the traffic series lacks
  one.
- **Sticky merge**: on rebuild, a site that comes back empty keeps its last-known-good value from
  the previous snapshot.

## 5. MCP server (`src/app/api/mcp/route.ts`)

GSC Gets speaks MCP (Model Context Protocol) over the **Streamable HTTP** transport in stateless
mode: every JSON-RPC message arrives as a POST and is answered with a plain JSON body, so the
endpoint keeps no session state and survives restarts. It supports `initialize`, `ping`,
`tools/list` and `tools/call`.

**Tokens.** Credentials are resolved in `src/lib/mcp/tokenAuth.ts`, with the pure scope rules in
`tokenScope.ts`. Token prefixes:

- `gscg_` — the main per-user token (`User.mcpToken`, stored hashed; managed under Settings via
  `/api/settings/mcp-token`). Legacy plaintext tokens are rewritten to the hashed form on first use.
- `gscg_link_` — connector links (`McpLink`, `/api/settings/mcp-links`): a separate token per client
  that reads and runs free actions by default, with writing and spending switched on per link by
  the owner, and revocable on its own.
- `gscgext_` — the browser extension's token (`src/lib/ext/token.ts`), used by `/api/ext/**`, not
  by `/api/mcp`.

The token is read from an `Authorization: Bearer` header (or `x-api-key`), or from a `?token=` query
parameter. The query form exists because Claude Desktop's *Add custom connector* dialog has no
header field. A URL ends up in logs and screenshots, so the main token sent that way is limited to
`read` and `act`; the header always wins when both are present. A token's capabilities are its
person's effective capabilities cut down to what the credential allows, so a viewer's agent cannot
do what the viewer cannot.

**The endpoint is excluded from the NextAuth request gate.** `src/proxy.ts` (Next.js 16's renamed
middleware, which runs on Node.js) lets `/api/mcp` and `/.well-known/*` through. Without that,
`withAuth` would answer an agent's POST with a redirect to the HTML login page, and the
`/.well-known/oauth-*` probes clients send before connecting would look like an OAuth server that
exists. Here those probes get 404, meaning "no OAuth". The token check is not skipped, only moved
into the route, which returns a JSON-RPC 401 for a missing or wrong token. It stays out of the
proxy because a database lookup there would run on every request to every path.

**Registry.** Tools are split across `src/lib/mcp/tools*.ts` (GSC core in `tools.ts`, plus
`toolsData`, `toolsMetrics`, `toolsSerpMon`, `toolsSerpCaptures`, `toolsMeta`, `toolsUptime`,
`toolsIndex`, `toolsBacklinkTox`, `toolsLocal`, `toolsReports`, `toolsContext`, `toolsLogs`) and
flattened into one `MCP_TOOLS` array at the bottom of `tools.ts`. Shared helpers live in
`shared.ts`. A duplicate tool name throws at module load, since `findTool` would otherwise silently
shadow one. Current tools:

`check_nap`, `compare_periods`, `execute_sql_query`, `fit_meta`, `get_ads_intel`,
`get_aeo_visibility`, `get_alerts`, `get_analytics`, `get_backlink_profile`, `get_backlinks`,
`get_backlink_toxicity`, `get_cannibalization`, `get_capabilities`, `get_clarity`,
`get_competitor_gap`, `get_content_decay`, `get_content_groups`, `get_ctr_benchmark`,
`get_disavow_file`, `get_domain_metrics`, `get_domain_traffic`, `get_engine_performance`,
`get_index_coverage`, `get_indexing_status`, `get_keyword_metrics`, `get_link_mentions`,
`get_local_profile`, `get_rank_history`, `get_rank_tracker`, `get_search_performance`,
`get_server_logs`, `get_site_audit`, `get_site_context`, `get_site_health`, `get_striking_distance`,
`get_uptime`, `get_yandex_ai_answers`, `inspect_url`, `list_reports`, `list_sites`,
`local_grid_preset_create`, `local_grid_preset_delete`, `local_grid_preset_run`,
`local_grid_presets`, `local_grid_scan_run`, `local_grid_scans`, `query_gsc_live`,
`serpmon_captures`, `serpmon_domains`, `serpmon_keyword_history`, `serpmon_market`,
`serpmon_projects`, `serpmon_run`, `serpmon_storms`, `update_site_context`.

**Every tool declares what it costs.** `McpTool.cost` is one of `local` (reads the local database),
`quota` (calls Google on the owner's OAuth: free, quota-limited), `net` (fetches over the network)
or `paid` (spends the owner's own provider credits). `tools/list` maps this onto the protocol's
`annotations` (`readOnlyHint`, `openWorldHint`, `idempotentHint`) plus a `_meta.cost` field,
`get_capabilities` returns the tools grouped by tier, and the `initialize` instructions explain the
tiers. The capabilities a call needs follow from the declaration (`requiredCapabilities()` in
`tokenScope.ts`): every call needs `read`, a `paid` tool needs `spend`, a tool with
`readOnly: false` needs `write`, and a tool may name a stricter one (`execute_sql_query` needs the
owner-only `manageSecrets`).

**Paid tools.** `serpmon_run` (`toolsSerpMon.ts`) is declared `net`: on a self-hosted A-Parser it
costs nothing. When the source it will actually use is a paid Serper or DataForSEO key, its handler
requires the `spend` capability (the route passes the same refusal a `paid` tool would get, as
`ctx.spendRefusal`) and `confirm: true` via `assertConfirmed()` (`shared.ts`), whose refusal text
tells the agent to ask the human rather than retry with the flag set. `local_grid_scan_run` and `local_grid_preset_run` (`toolsLocal.ts`) are
also declared `paid` (they issue gridSize² queries on the configured rank provider), so they need
`spend` and always `confirm: true`. Paid runs are asynchronous: they return an id
immediately and the agent polls (`serpmon_storms`, `local_grid_scans`).

Tool-level failures (bad site name, empty data) are returned as tool results with `isError: true`
rather than JSON-RPC protocol errors, so agents can read the message and self-correct. Adding a tool
means adding one object (name, description, `cost`, JSON schema, handler) to the relevant array.
Two convenience GETs sit outside the protocol for debugging a connection: `GET /api/mcp` reports
whether the token was accepted, and `GET /api/mcp/tools` returns the registry as plain JSON.

## 6. Site Audit crawler (`src/lib/audit/crawler.ts`)

A dependency-free technical audit: `fetch` through the SSRF-safe fetcher plus deterministic
HTML/header extraction, no headless browser. The rule registry in `rules.ts` (57 rules) is the
single source for crawler evaluation, UI labels and severity, exports, verification and MCP.
`pageSignals.ts` owns parsing so attribute order and JSON-LD edge cases are unit-tested outside a
live crawl.

The crawler BFS-walks same-host pages from the site root (up to 5,000 pages, 4 workers,
manual-redirect mode so 3xx chains are visible, a politeness delay per request), then runs passes
that need the whole crawl map: broken internal links, duplicate titles and near-duplicates,
redirect traces, hreflang, and joins against sitemap, Search Console inspection and server-log
data. A PageSpeed Insights stage samples pages when configured. Results land in `SiteAuditPage` rows
plus a JSON summary on `SiteAudit`.

The health score (`healthScore.ts`, version 2) is scored per page and averaged: a page with any
critical finding scores 0, otherwise it loses 8 points per distinct scored warning, never going
below 40. Info rules and `affectsScore: false` rules cost nothing, a single-hop redirect to the
same site is left out of the average, and so is a page closed with noindex on purpose unless it has
a scored finding of its own. Version 1 counted the share of pages with any finding. Stored audits
are rescored once at boot (`scoreBackfill.ts`), keeping the old value as `healthScoreV1`; v2 is
never below v1 on the same rows, so rescoring cannot fire a low-score alert.

Site-wide checks ride along outside the per-page issue model:

- **AI Crawlability** (`src/lib/audit/aiCrawl.ts`) fetches `/robots.txt` and `/llms.txt` once and
  reports, per AI crawler (GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Google-Extended, CCBot,
  Bytespider), whether it is allowed, blocked or unknown. Stored under the summary's
  `aiCrawlability` key and rendered as its own card.
- The per-page **`js_rendered`** info rule flags a near-empty JS app shell. On such pages
  `thin_content` and `h1_missing` are suppressed because they describe the empty raw shell, not the
  rendered page.

**Queue.** `POST /api/audit` creates a `SiteAudit` row with status `queued`; that row is the order,
so a restart loses nothing. `src/lib/audit/queue.ts` gives queued rows one of the workspace's
concurrency slots (default 2) with an atomic claim, applies the retry policy, and offers
pause/cancel/retry. `auditScheduler.ts` re-picks orphaned rows at boot and enqueues scheduled
audits. One active (running or queued) audit per site is enforced. A running audit with no
heartbeat for five minutes is atomically claimed and restarted (`recoverStaleAudits()`), with its
partial pages cleared first.

## 7. Notifications

Alerts are evaluated by an hourly in-process scheduler (`src/lib/alertScheduler.ts`, started from
`instrumentation.ts`) over data the app already holds: rank drops, week-over-week traffic drops,
SSL expiry, low audit scores, noindex findings, backlink losses, low provider balances and others.
Thresholds are user-configurable. Every fired alert is an `AlertEvent` row whose unique `dedupeKey`
(for example `ssl_expiry:<siteId>:<isoWeek>`) makes re-firing a no-op.

Delivery goes through `notifyUser()` (`src/lib/notify.ts`), which fans out to every configured
channel: the owner's own Telegram bot, a Slack Incoming Webhook, and the channels in
`src/lib/notify/channels.ts` (Discord, Microsoft Teams, SMTP email, an HMAC-signed generic webhook)
plus web push (`PushSubscription`). Each channel can filter by event type. Every user-supplied URL
or host passes the SSRF check before any request.

## 8. Shared dashboards

A site can expose a **read-only guest link**: `Site.shareToken` (+ `shareEnabled`) is a random
token generated from the site's Settings tab. The public page `/share/[siteId]/[token]` reuses the
regular site dashboard with the token passed down, and `verifyAuthOrShare()`
(`src/lib/authShare.ts`) lets data routes accept either a session or a valid `shareToken` scoped to
that one site. The proxy lets `/share/*` and API calls carrying `shareToken` through, and each such
route re-validates the token. Revoking or regenerating the token invalidates old links. Share pages
render outside the app shell via the `AUTH_PATHS` exclusion in `DashboardShell`. Client reports
have their own token-based links (`/share/report/[token]`).

## 9. Extending the project

- **Add an LLM provider**: extend the provider chain in `fetchLLMOnce()` (`src/lib/llm.ts`) with
  the new request/response shape, a branch in `fetchLLMVision()` if it should accept images, and a
  default in `src/lib/providerDefaults.ts`. Call sites go through `fetchLLM`/`fetchLLMDetailed`.
- **Add an MCP tool**: add one object to the relevant `src/lib/mcp/tools*.ts` array with an honest
  `cost` (and `readOnly: false` if it changes state); `tools/list` and `tools/call` pick it up.
- **Add a background job**: write a `start…Scheduler()` that is a no-op until configured and start
  it from `src/instrumentation.ts`; persist progress on a row with `heartbeatAt` rather than in
  memory.
- **Add a table**: add the model to `prisma/schema.prisma`; read it defensively (raw SQL in
  `try/catch`) if instances may run the code before `prisma db push`, and add it to
  `EXPECTED_TABLES` in `src/app/api/system/schema/route.ts` so a missing table is reported.
