# Uptime Monitor

The uptime monitor answers a question that Search Console answers too late: "is the site down
right now". Each site gets a status dot on the dashboard, sites that are down move up into the
"Needs attention" group, an alert goes to Telegram/Slack when a site goes down and when it
recovers, and the incident history is on the Health tab.

**Cost: free, it runs on your server.** There are no external paid services: a check is one
HTTP GET from your instance to your site.

## What is checked

- **URL**: by default the site root (`sc-domain:example.com` → `https://example.com/`). You can
  change it to any page (including a "liveness" endpoint such as `/health`).
- **HTTP code** must fall within the "allowed" codes (default `200-399`; the format is ranges
  and single codes separated by commas).
- **Keyword** (optional): the page must contain this text. This catches "the site answers 200
  but serves an empty template".
- **Latency**: from the start of the request to the end of reading the body (safeFetch buffers
  the whole body before it resolves and does not expose a "headers received" point). The
  keyword is searched in the body, so the body is always read; "slow" honestly means "slow for
  the user". The response is capped at 2 MB.
- User-Agent is `GSCGets-Uptime/1.0`, redirects are limited to 5, and the timeout is
  configurable.

## When a site counts as "down"

Not on the first error: the status changes to `down` after **N failures in a row** (default 2,
configurable). The first failure of a monitor in the `up` status schedules a quick recheck 30
seconds later, so a short network hiccup does not open an incident.

An incident starts at the **first** failed check of the series (not the confirming one);
otherwise the downtime would be understated by one interval. If the series is broken by a
success before the threshold, the incident is deleted: "1 failure, then success" is not an
incident.

**Only a transition is an event.** A site that was already down when monitoring was turned on
does not get a "down" alert: you already know. Alerts fire only on the `up → down` transition
and once per incident (`AlertEvent.dedupeKey`). "Recovered" arrives with the length of the
downtime. While the site stays down, reminders come every N hours (0 = off). A separate switch,
"also alert on slow" (degraded), is off by default.

## Why there is no alert when the server's own network fails

If, in one pass, almost all sites "go down" with network causes (timeout/DNS/connect), the
failure is on the **server itself**, not on the sites: with ≥ 3 monitors checked and ≥ 80%
failing on the network, the status of all monitors becomes "check unavailable (server
network)", the dots turn grey, state does not change, no incidents are opened and there are no
alerts. The results are written to the check history as they are. HTTP errors (for example 500)
do not fall under this rule, because they are a problem with the sites, not the network.

Note that grey checks during this period are still recorded in the history, so the "24 h
uptime" in a dot's tooltip may dip after a failure of the server's own network. That honestly
reflects the fact that no checks were happening. Long-term percentages (7/30/90 days, from the
daily aggregates) are not spoiled by a single failed pass.

The "≥ 3 monitors in one pass" rule is weak on its own: checks are deliberately spread out over
time, and a pass usually checks 1-5 sites, so a server network failure would not reach the
quorum in such passes. That is why a second protection also works, the **witness check**.
Before any monitor moves to "offline", the server asks two external witnesses
(`google.com/generate_204` and `cloudflare.com/cdn-cgi/trace`). If both are unreachable, the
problem is on our side, and confirming "down" is frozen until the first healthy pass: there is
no "offline" status and no "down/recovered" alerts. On a healthy server this costs nothing: the
witnesses are polled only when there is an actual failure to confirm (at most once per
30-second pass).

## Heartbeat: who reports that the server itself is down

Settings → Uptime monitoring → Heartbeat URL. If set, GSC Gets pings it no more than once a
minute. An external service (healthchecks.io, UptimeRobot heartbeat, Better Stack) raises an
alarm when the pings stop arriving, that is, when your VPS, container or process dies. It is
cheap and covers the one case the monitor cannot check itself.

## Cloudflare and 403

Some WAFs/CDNs block unknown User-Agents. The check then gets an honest 403 and the site looks
down although it works. The fix is to add the code to the "allowed" list on the Health tab:
`200-399,403`. The same applies to 401 (basic auth) and other expected codes.

## Data and retention

- **Raw checks** (`UptimeCheck`): 7 days, then deleted by the daily cleanup.
- **Daily aggregates** (`UptimeDaily`): kept forever. Checks, failures, sum/maximum of latency
  (for successes), and downtime by day.
- **Incidents** (`UptimeIncident`): start, end, reason. Duration is counted from the first
  failure of the series.
- Auto-creation: a monitor is created for every live (not archived, not hidden) site in the
  workspace that has the option enabled (on by default). The first checks are scattered
  randomly within the interval.

## API and MCP

- `GET /api/uptime/status`: badges for all sites (dashboard, every 60 s).
- `GET·PUT /api/uptime/[siteId]`: summary and monitor settings. Changing the URL resets the
  status and checks immediately.
- `POST /api/uptime/[siteId]/check`: "check now".
- `GET·PUT /api/uptime/settings`: workspace settings.
- MCP: `get_uptime` gives the statuses of all sites, or the summary of one (`site`).

If the tables do not exist yet (`db push` was not run after the update), the API answers
`{ notMigrated: true }` and the UI asks you to run `npx prisma db push`.
