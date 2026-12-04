# MCP Setup — Connect AI Agents to GSC Gets

GSC Gets exposes an MCP (Model Context Protocol) server at `/api/mcp`, so AI agents can query
your SEO data directly: Claude Code, Claude Desktop, Cursor, Codex CLI, or any MCP-capable
client.

Tools are grouped by what calling one actually costs you, and `get_capabilities` reports the
grouping so an agent can see it before choosing:

| Tier | What it does | Cost |
|---|---|---|
| **local** | Reads your instance's SQLite database | Free, instant — most tools |
| **quota** | Calls a Google API on your own OAuth | Free, but spends Google's daily quota |
| **net** | Fetches a third-party page over HTTP | Free |
| **paid** | Spends **your own** AI or DataForSEO credits | Refuses to run without `confirm: true` |

The only paid call left is `fit_meta` with `allow_llm: true`, which uses your own AI key and
refuses to run without `confirm: true`. Everything else is local, quota or net.

## 1. Generate a token

**Settings → Integrations → Generate token.** The token (`gscg_…`) grants access to all your
GSC Gets data — treat it like a password; you can rotate or revoke it on the same page.

It is shown **once**, when you create it: the server keeps only a hash, and the page afterwards
shows just its beginning (`gscg_1a2b3c4…`) with when and from which address it was last used.
Lost it? Rotate it. You get a notification (Telegram, Slack, e-mail… whatever channels are on)
when a token is used from an address it has never been used from before.

Sent in an `Authorization: Bearer` header the token can do everything your role allows. Sent in
a URL (`?token=`) it only reads and runs free actions — see Claude Desktop below.

## 2. Connect your client

The endpoint is `https://your-domain.com/api/mcp` (Streamable HTTP transport).

**Claude Code**

```bash
claude mcp add --transport http gscgets https://your-domain.com/api/mcp \
  --header "Authorization: Bearer gscg_YOUR_TOKEN"
```

**Claude Desktop** — its connector dialog only takes a URL, so the token has to travel in it.
Do not use your main token for that: create a **connector link** in Settings → API & MCP →
*Connector links*. A link is a separate token made for one client: it reads and runs free
actions, and you tick *Allow changes* and/or *Allow publishing and spending* only if this client
needs them. Each link can be revoked on its own. Then Settings → Connectors → *Add custom
connector*, and paste the link as the **URL**:

```text
https://your-domain.com/api/mcp?token=gscg_link_…
```

Leave **Advanced settings** empty. Those two fields are *OAuth Client ID* and *OAuth Client
Secret* — Claude Desktop's connector dialog has no field for an `Authorization` header, so a
token pasted there is read as an OAuth client id, does nothing, and the connector fails
without explaining why. That is the single most common reason this does not connect. Claude
Code, Cursor and Codex all send headers properly; only the Desktop dialog is limited.

Why the limits: a URL is the credential that ends up in access logs, browser history,
connector configs, screenshots and support chats. A leaked read-only link exposes data; a
leaked unrestricted one could publish to your WordPress sites and spend your AI credits. The
main token still works in a URL — but only for reading and free actions; a tool that needs more
answers with an error that says so. If you would rather keep any token out of the URL, use the `mcp-remote` bridge instead — Settings →
Developer → *Edit Config*, then restart Claude Desktop (needs Node.js installed):

```json
{
  "mcpServers": {
    "gscgets": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://your-domain.com/api/mcp",
               "--header", "Authorization: Bearer gscg_YOUR_TOKEN"]
    }
  }
}
```

**Cursor** — add to `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "gscgets": {
      "url": "https://your-domain.com/api/mcp",
      "headers": { "Authorization": "Bearer gscg_YOUR_TOKEN" }
    }
  }
}
```

**Codex CLI** — add to `~/.codex/config.toml`:

```toml
[mcp_servers.gscgets]
url = "https://your-domain.com/api/mcp"
http_headers = { "Authorization" = "Bearer gscg_YOUR_TOKEN" }
```

Then try: *“Look at mysite.com in GSC Gets — which keywords are in striking distance and what
should I do first?”*

### Tokens and team roles

A token belongs to a person, and that person has a workspace role. An agent therefore reads the
owner's data — there is no other data on the instance — but inherits the same ceiling as its holder:
a viewer's token cannot call a tool that writes, and only `admin` or the owner can call the three
paid tools. A suspended member's token stops working on the next call.

## 3. Available tools

### Search performance (local)

| Tool | Returns |
|---|---|
| `get_capabilities` | Instance overview: tool list by cost tier, data freshness, which modules have data — call first |
| `list_sites` | Every connected site across all Google accounts |
| `get_search_performance` | GSC totals + top queries/pages for a date window; `page` param scopes to one page |
| `compare_periods` | Period-over-period deltas: winners, losers, new & lost queries/pages |
| `get_striking_distance` | Query + page pairs at positions 4–20 with impressions, for one site or `all`, sorted by estimated extra clicks at #3 — fastest wins |
| `get_cannibalization` | Exact-query conflicts by default (one site or `all`); `mode=related` adds deterministic related-intent clusters, page roles, winner changes from the last 28 days of per-day data, and review-only actions |
| `get_content_decay` | Every page trending down over two equal complete windows (56 or 14 days); Lost = traffic gone to zero, Critical past −25%, Warning past −5% |
| `get_ctr_benchmark` | Top-10 queries whose real CTR trails the benchmark for their position — a snippet problem, not a content one |
| `get_content_groups` | Your Content Groups and Topic Clusters with aggregate performance |
| `get_engine_performance` | Bing / Yandex portfolio from the server-side snapshot |

### Rankings, visibility and links (local)

| Tool | Returns |
|---|---|
| `get_rank_tracker` | Tracked keyword positions with direction |
| `get_rank_history` | Every RankCheck point per keyword — the trend, not just the latest standing |
| `get_aeo_visibility` | AI answer-engine citation state per tracked question |
| `get_backlinks` | The site's own backlink inventory with liveness/index status |
| `get_link_mentions` | Competitor backlinks (Link Monitor) + multi-linker domains |

### Market data — difficulty, competitors

Everything Search Console cannot see: how much demand exists, how hard a keyword is, and who is
winning it. The cached tools read data a human already paid for; only `research_keywords` can
create new data, and it is the one that costs money.

| Tool | Tier | Returns |
|---|---|---|
| `get_keyword_metrics` | local | Volume, difficulty and CPC for specific keywords from the metric cache. Missing ≠ zero volume |
| `get_competitor_gap` | local | Competitors' keywords joined against your GSC data, bucketed close / weak / missing. `country: "yandex"` = the Keys.so Yandex market, judged against your own Yandex positions |
| `get_domain_metrics` | local | Referring domains, backlinks, estimated traffic for any domain in the cache |
| `get_backlink_profile` | local | A site's referring domains, live and lost, with stored history (`provider`: ahrefs / semrush / majestic / keysso / all) |
| `get_yandex_ai_answers` | local | Keys.so: queries whose Yandex AI answer cites the site, its place among the sources, and who is cited beside it — the stored report from Visibility → Yandex AI |

### Backlink toxicity, local SEO, reports

The wave-«November» surfaces. The two paid ones bill your SERP key one query at a time and
refuse to run without `confirm: true`, price stated up front.

| Tool | Tier | Returns |
|---|---|---|
| `get_backlink_toxicity` | local | Toxicity of the site's own backlink profile judged for **its own niche** (`Site.backlinkNiche` marker groups are not toxic here); donor distribution, worst donors with signal codes |
| `get_disavow_file` | local | The Google Disavow file built **only** from links marked by hand, with reasons as comments |
| `get_local_profile` | local | The Local business card (NAP in E.164, hours, price range, sameAs, service areas, GBP account/location) plus the generated LocalBusiness JSON-LD with Google-requirements validation |
| `check_nap` | net | NAP check of the site's own pages against the profile: homepage, contact pages, footer — phones by digits, addresses by folded-string similarity |
| `list_reports` | local | White-label client reports with schedule, recipients, client-link state and the last sent snapshots |

### Health, indexing and infrastructure (local)

| Tool | Returns |
|---|---|
| `get_site_health` | SSL / Safe Browsing / VirusTotal / Core Web Vitals snapshot |
| `get_uptime` | Uptime status of every site, or one site's full summary (latency, incidents, uptime %) |
| `get_server_logs` | Imported server access logs: verified search-engine and AI crawler activity, Googlebot per day, most crawled paths and errors |
| `get_indexing_status` | Sitemap index-status counts + recent URL inspections (cached) |
| `get_index_coverage` | Index coverage by day, not-indexed reasons, recent traffic losses and the Google URL Inspection quota state |
| `get_site_audit` | Latest built-in-crawler audit: health score, issues, affected URLs |
| `get_clarity` | Microsoft Clarity behaviour data: dead clicks, rage clicks, scroll depth |
| `get_alerts` | Alerts that actually fired: rank drops, traffic drops, SSL expiry, low audit scores |
| `execute_sql_query` | An arbitrary read-only SELECT against the local SQLite tables (advanced analysis). Owner's token only; credential tables and token/key/password columns are refused |

### Meta tags

| Tool | Tier | Returns |
|---|---|---|
| `fit_meta` | local (**paid** with `allow_llm: true`, needs `confirm`) | Fits title/description into the audit band: deterministic trim/pick first, up to 2 AI repair calls only when asked for |

### Live Google calls (quota)

| Tool | Returns |
|---|---|
| `query_gsc_live` | LIVE Search Analytics with country/device/date dimensions |
| `inspect_url` | LIVE URL Inspection for up to 10 URLs (also updates the Indexing tab) |
| `get_analytics` | LIVE GA4: sessions, engagement, key events, revenue vs the previous period |

### Custom SQL Queries
Using the `execute_sql_query` tool, your AI agent can perform advanced custom analyses by executing SQLite queries. Key read-only tables include:
- `Site` (id, url, siteId, tags, brandedKeywords, clarityProjectId, ga4PropertyId)
- `DailyMetric` (siteId, date, url, query, clicks, impressions, ctr, position)
- `TrackedKeyword` (keyword, country, device, lastPosition, prevPosition, lastUrl)
- `SitemapUrl` (siteId, url, googleStatus, googleChecked, xrStatus)
- `SiteAudit` (siteId, status, finishedAt, pagesCrawled, summary)
- `Backlink` (siteId, url, title, isAlive, xrStatus)

Safety model: the query runs on a **separate SQLite connection opened read-only at the
engine level** (writes are impossible regardless of query text), only a single
SELECT/WITH statement is accepted, the credential tables (`User`, `Account`, `Session`)
are blocked entirely, results are capped at 500 rows, and rows carrying a `userId`/`siteId`
column are additionally scoped to your own sites.

## Troubleshooting

**You get an HTML login page, or a 307 to `/api/auth/signin`.** Your instance predates the
request-gate fix — `withAuth` was matching `/api/mcp` and redirecting before the route could
read your `Authorization` header. (The gate lives in `src/proxy.ts`; it was `src/middleware.ts`
until Next.js 16 renamed the convention.) Update to the current version: on Railway, redeploy;
with Docker, `git pull && docker compose up -d --build`.

**Claude Desktop says the connector failed, with no detail.** Almost always the token was
put into *Advanced settings* rather than the URL — see the Claude Desktop step above. Those
fields are OAuth client credentials, not a place for this token. Clear them, and put
`?token=gscg_…` on the end of the URL instead.

**Checking a connection by hand.** `GET https://your-domain.com/api/mcp` returns JSON
describing the server and whether your token was accepted, and `GET /api/mcp/tools` returns
the registry as plain JSON. Neither is part of the MCP protocol — clients POST JSON-RPC to
`/api/mcp` — but they turn "it doesn't work" into a specific answer:

```bash
curl -s https://your-domain.com/api/mcp/tools -H "Authorization: Bearer gscg_YOUR_TOKEN"
curl -s "https://your-domain.com/api/mcp/tools?token=gscg_YOUR_TOKEN"   # the Desktop form
```

A 401 means the token is wrong or was rotated; anything else means the URL or the proxy is.
If the header form works and the query form does not, your reverse proxy is stripping the
query string.

**A tool reports the table is not available.** That instance has not run `npx prisma db push`
since the model was added. Tools degrade to an empty result with a note rather than failing
the whole call, so this shows up as a missing module rather than a broken agent.

## Security notes

- The token authorizes access to everything the owning account sees. One token per
  account; rotating invalidates the old one immediately.
- The endpoint is stateless JSON-RPC over HTTPS — no session is stored server-side.
- Paid tools cannot fire by accident: they refuse to run without an explicit
  `confirm: true`, so an agent exploring the registry cannot bill you for a call it made to
  see what came back.
- Keep your instance behind HTTPS (the default VPS install does this via Let's Encrypt);
  never paste the token into untrusted tools.
