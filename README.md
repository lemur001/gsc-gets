# GSC Gets

A self-hosted Google Search Console dashboard for your own sites: GSC analytics without the
16-month and 1,000-row limits, rank and SERP tracking, site-health checks, and client reports.
It runs as one service with SQLite. It's set up for Railway (one click), and also runs anywhere
Docker or Node 22+ runs.

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/gsc-gets)

This is a trimmed fork of [OpenGSC](https://github.com/fenjo26/OpenGSC) (MIT). It removes:
- the link-buying, PBN, expired-domain, mass-indexing and AI content-generation features;
- the non-English translations;
- the author's affiliate and donation links;
- the self-updater and the internet installer.

The data-collection core is unchanged.

## What it does

**Search Console analytics**
- Daily sync of every GSC property into a local database, so history is kept past 16 months.
- Per-site dashboard: clicks, impressions, CTR and position by query, page, country and device.
- Striking-distance keywords, cannibalization, decaying pages, annotations.
- GA4 and Microsoft Clarity panels, plus Bing Webmaster and Yandex Webmaster data where those are connected.

**Rank and SERP tracking**
- Rank tracker with scheduled checks (A-Parser, DataForSEO, SearXNG or another SERP provider).
- SERP monitor: tracks who ranks for a keyword set and what changed between captures.
- Local SEO: map-pack grid checks and NAP consistency.
- Competitor comparison.

**Site health**
- Site crawler and audits, scheduled re-audits, hreflang checker, Googlebot vs. browser view.
- Index-status checks (GSC URL Inspection), uptime monitor, server-log analysis.
- Backlink profile with toxicity scoring, lost-link recovery and disavow export.

**Integrations**
- Browser extension (MV3) that talks to your own server: page summary, quick audit and a SERP overlay.
- MCP server at `/api/mcp`, so AI agents can query your data with a scoped token.
- Alerts by email, Telegram or web push; scheduled client reports; database backups.

## Requirements

- Node.js 22+
- A Google Cloud OAuth client (for Search Console access)

## Deploy on Railway (default)

**One click:** press **Deploy on Railway** above, enter your email, and deploy. The template
creates the service, a volume for the database, a public domain and a generated owner password
(shown in the service's Variables tab as `OWNER_PASSWORD`).

**Or from a clone, with the Railway CLI:**

```bash
npm i -g @railway/cli     # once
npm run railway
```

It asks for your email, then creates the project, a volume for the database, a public
domain and your login. It prints the URL and a generated password. Running `npm run railway`
again redeploys the current code.

The service settings (Dockerfile build, `/data` volume, health check, one replica) are in
`.railway/railway.ts`. Preview changes with `railway config plan` and apply them with
`railway config apply`.

The container handles the rest on boot:
- generates and keeps the session secret on the volume;
- sets the public URL from Railway's domain;
- creates your owner account once;
- runs the app as a non-root user.

It refuses to start without a volume or an owner login, so a fresh public instance can never
be claimed by a stranger.

To pull Search Console data, add a Google OAuth client:
1. Create a **Web application** OAuth client in Google Cloud.
2. Set the redirect URI to `https://<your-app>.up.railway.app/api/auth/callback/google`.
3. Enable the Search Console API.
4. Set the credentials on the service: `railway variable set -s gsc-gets GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=...`
5. In the app, open **Settings → My Google Accounts** and connect.

Railway variables you may set (all optional except the first two):

| Variable | Default |
|---|---|
| `OWNER_EMAIL`, `OWNER_PASSWORD` | set by `npm run railway`; used on first boot only. After that, change the password in Settings. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none; needed for Search Console data |
| `NEXTAUTH_URL` | `https://$RAILWAY_PUBLIC_DOMAIN` |
| `NEXTAUTH_SECRET` | generated once, stored on the volume |

Keep it at one replica: the database is SQLite on the volume. `.railway/railway.ts` pins that.

## Run it anywhere else

### Docker (any server or VPS)

```bash
cp .env.template .env     # set NEXTAUTH_URL, OWNER_EMAIL, OWNER_PASSWORD, GOOGLE_CLIENT_*
HOST_BIND=127.0.0.1 docker compose up -d --build
```

- The container port is published on `HOST_BIND` only, and there is no default. Use `127.0.0.1`
  behind a reverse proxy (Caddy, nginx) that adds HTTPS, or a LAN address for home use.
- Behind a proxy, set `GSCGETS_CLIENT_IP_HEADER` to the header it overwrites with the visitor's
  address (`x-real-ip`, `cf-connecting-ip` or `x-forwarded-for`), so login limits apply per visitor.
- The owner account is created on first boot from `OWNER_EMAIL` and `OWNER_PASSWORD`. Or run
  `docker compose exec gscgets node scripts/create-owner.mjs --email you@example.com`.
- Data lives in the `gscgets-data` volume.

### Node, no Docker

```bash
npm ci
cp .env.template .env     # set BIND_ADDR, NEXTAUTH_SECRET, NEXTAUTH_URL, GOOGLE_CLIENT_*
npx prisma db push
npm run build
node scripts/create-owner.mjs --email you@example.com --password '...'
npm start                 # listens on $BIND_ADDR:$PORT only
```

`npm start` refuses to run without `BIND_ADDR`. Set it to the machine's LAN address.
- Don't use `0.0.0.0` on a machine with a public interface.
- Don't port-forward the app.

Every page requires sign-in, except share links you create yourself.

## Security changes in this fork

- **Outbound fetches:** fetches of user-supplied URLs go through `src/lib/security/safeFetch.ts`. It blocks loopback, LAN and cloud-metadata addresses unless `GSCGETS_ALLOW_PRIVATE_TARGETS=1`.
- **Metrics balance check:** custom gateway URLs are validated the same way, and the check needs the `spend` permission.
- **Share links:** a guest can only query search-engine data for the site the link was issued for.
- **Rate limiting:** no forwarding header is trusted unless `GSCGETS_CLIENT_IP_HEADER` names one.
- **Secret:** signed share links refuse to work without a real `NEXTAUTH_SECRET`.
- **Upstream calls:** no code fetches or runs anything from the upstream project. There is no updater and no telemetry.

## Development

```bash
npx tsc --noEmit       # type check (the Next build skips it)
npm run test:unit      # node:test suites
npm run lint
```

Three date tests fail upstream as well, because they depend on the local timezone. They are in `periodWindow` and in `serpmon/domains` (`ageMonths`).

More setup detail is in `docs/`: GA4, search engines, MCP, metrics providers, reports, uptime, local SEO and the extension.

## License

MIT, see `LICENSE`. Original work © OpenGSC contributors.
