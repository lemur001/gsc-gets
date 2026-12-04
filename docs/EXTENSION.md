# GSC Gets browser extension (Chrome / Edge, MV3)

The extension lives in the repository's `extension/` folder and is **not published in the
Chrome Web Store**. It is installed as an "unpacked" extension. This is deliberate: the extension
works with your self-hosted instance, so a store would have nothing to sign or review.

What it does (v1.1):

- **Side panel instead of a popup.** Clicking the icon opens the side panel (Chrome 116+). It
  stays open while you navigate the site and updates itself when you switch tabs. The popup is
  kept as a fallback for older browsers.
- **Page analysis** (the "Page" tab, all done locally in the browser):
  - Overview: title and description with length limits and bars, canonical, robots, lang,
    viewport, word count, issues by group, and a transparent page score.
  - Headings: H1-H6 tree, hidden and skipped levels; clicking scrolls to the heading.
  - Links: internal/external/nofollow, page areas (in text / menu / footer / top of body),
    search and filters.
  - Images: alt, dimensions, format, lazy loading, thumbnails.
  - Schema: JSON-LD and microdata types, with a Rich Results Test button.
  - Social: Open Graph preview plus all og: and twitter: tags.
  - robots and sitemap: loads robots.txt, gives a verdict on whether a URL is blocked for
    Googlebot, and searches for the URL in the sitemap.
  - Speed: LCP/FCP/TTFB/CLS with Google's thresholds. This is lab data from your own browser,
    not CrUX.
- **On-page issue highlighting.** Outlines are drawn inside a single shadow host: images
  without alt, extra H1s, nofollow links, external links, links without text. No classes or
  attributes are added to page elements, and turning it off leaves no trace.
- **Export.** CSV of links, images and headings, and JSON of the whole analysis (with BOM for
  Excel).
- **GSC Gets layer for your own pages** (the "GSC Gets" tab, reads your GSC data): the main query
  over 28 days and whether it matches the title/H1, whether the URL is in the sitemap, index
  status, "fit meta" (free and code-based; with AI only after you confirm), Rank Tracker
  positions, and issues from the latest audit.
- **Google results overlay** (enabled in settings, only on the Google domains you choose): a
  line of GSC Gets data under each result (DR, age, SERP Monitor, whether it links to you), a
  header with your positions for the query from GSC and Rank Tracker, query metrics from the
  cache, and the buttons "To Rank Tracker", "To SERP Monitor", "Save results" and "Check
  cloaking" (Googlebot vs. browser, with the Referer from the results page). A saved snapshot
  goes to SERP Monitor under "Snapshots from browser". It is not included in diffs or storms,
  because it is a personal result page from your IP.
- **Send to GSC Gets:** the index-check queue, a keyword, or a CSV from a table. Also a URL
  summary and a quick audit.

## Installation

1. **Prepare the folder.** The extension is plain source in `extension/`; no build is needed.
   To make an archive (for example, for a second computer):

   ```bash
   cd extension && zip -r ../gscgets-extension.zip .
   ```

2. **Install.** Open `chrome://extensions` (Edge: `edge://extensions`), turn on **Developer
   mode**, click **Load unpacked**, and select the `extension/` folder. After every code update,
   click "Reload" on the extension card.

3. **Token.** GSC Gets → Settings → **Browser extension** → "Create token". There is one token
   per user (`User.extToken`), separate from the MCP token: revoking the extension does not
   affect agents, and the reverse is also true. Reissuing immediately revokes the old token.

4. **Extension settings.** Right-click the icon → "Settings" (options): enter the instance URL
   (for example `https://gscgets.example.com`) and the token. "Save" also requests the optional
   host permission for exactly the instance origin. You can decline it, in which case requests
   go through the server's CORS headers. "Test connection" makes one free request and checks
   the URL, token and allowlist at once.

5. **Extension ID for CORS.** On the extension's settings page, copy the **extension ID** (32
   characters) and paste it into Settings → Browser extension → "Allowed extension IDs".
   Without it the server answers `403 origin_not_allowed`. The ID stays stable as long as the
   extension is loaded from the same folder; installing from a different folder gives a new ID.

6. **Optional permissions** (in the same settings):
   - "Analyze any page without clicking the icon": the "all sites" permission for the panel.
     Without it, analysis of other sites works after clicking the icon (activeTab). With it,
     analysis runs automatically when you switch tabs. The robots tab needs the same permission
     to read robots.txt/sitemap directly from the panel.
   - "Google results overlay": turn it on and tick the Google domains you want (google.com and
     the interface-language domain are suggested by default). The permission is requested when
     you press "Save", and only for the ticked domains.

## What the extension sends to the server

Only what you clicked, plus the token in a header:

| Action | Request | What is sent |
|---|---|---|
| Open panel/popup | `GET /api/ext/page?url=` | URL of the current tab |
| "GSC Gets" tab | `POST /api/ext/insights` | URL, title, description, first H1 |
| "Fit meta" | `POST /api/ext/meta-fit` | same, plus page language (with AI only after confirmation, up to 2 requests to your model) |
| Overlay | `POST /api/ext/hosts` | hosts (up to 100) and, from the overlay, the query itself plus gl/hl |
| "Get age and DR" | `POST /api/ext/hosts/enrich` | hosts (up to 20, RDAP/WHOIS and free DR) |
| "To index-check queue" | `POST /api/ext/index-queue` | URL of the current tab |
| "Save results" | `POST /api/ext/serp/capture` | query, Google domain, gl/hl, positions with URL/title/snippets |
| "To Rank Tracker" / "To SERP Monitor" | `POST /api/ext/serp/action` | query and the chosen site/project |
| "Check cloaking" | `POST /api/ext/cloak` | URL, title and snippet of the result |

Page analysis, the audit and Core Web Vitals are computed in the browser and never leave it.
Page HTML, paragraph text and forms are never sent. Content scripts (the panel on a third-party
page, the overlay) do not use the network themselves: the extension's service worker makes the
requests, restricted to an allowlist of paths. Browsing history is not sent: the summary is
fetched only while the panel is open.

## Server-side security

- `/api/ext/**` is open in `src/proxy.ts` without a session, but each route checks access
  itself: `Authorization: Bearer gscgext_…` → user → their role in the workspace (as with the
  MCP token: a viewer's token cannot queue URLs, which needs "act", or spend credits, which
  needs "spend").
- Token comparison is constant-time (sha256 + `timingSafeEqual`).
- CORS: `Access-Control-Allow-Origin` is set only for `chrome-extension://<id>` from
  `User.extAllowedIds`. If the origin does not match, the answer is `403`. There is never a
  `*`.
- Rate limit: 60 requests per minute per token (a sliding window in process memory); above
  that the answer is `429` with `Retry-After`. The overlay makes one `hosts` request per
  results page, and responses are cached for 10 minutes. "Check cloaking" has its own limit of
  6 per minute.
- Reading needs `read`; free actions and network checks need `act`; writes (Rank Tracker, SERP
  Monitor) need `write`; anything that spends money needs `spend` and only with `confirm: true`
  from you.

## Extension permissions

- `activeTab`: access to a tab only at the moment you click the icon or a menu item.
- `contextMenus`, `storage`, `scripting`: the menu, settings in `chrome.storage.local`, and
  injection of the page-analysis scripts.
- `sidePanel`: the side panel itself (Chrome 116+; older browsers keep the popup).
- `tabs`: the panel needs to see the active tab's URL when you switch tabs (without it
  `tab.url` is empty). This permission does not read tab contents.
- `optional_host_permissions: http://*/*, https://*/*`: a **pattern** from which Chrome grants
  specific origins on your click: the instance origin (when saving settings), "all sites" (for
  the panel and robots), and the ticked Google domains (for the overlay). The manifest has
  neither `host_permissions` nor `<all_urls>`: until you explicitly allow it, the extension
  cannot reach any site, except through the server's CORS check. A permission revoked in
  `chrome://extensions` removes the domain from the overlay settings at the next start.

## Language

`chrome.i18n`, `_locales/{en,ru}`. The language follows the browser interface. The app's other
languages will come to the extension later.

## Limitations

- The overlay shows volume, CPC and competition (as in Keywords Everywhere) only from the cache
  (`KeywordMetricCache`). The extension never queries Ahrefs itself, because that costs units.
- The overlay reads only the results page you opened yourself; the extension has no SERP
  scraper of its own. Browser snapshots are personal: they do not enter SERP Monitor diffs or
  storms, and you can only compare them manually with the nearest automatic snapshot.
- Google's DOM changes. The results parser (`lib/serpParse.js`) keeps fallback selectors and,
  if it fails, silently draws nothing and the page is not broken. Other extensions (Keywords
  Everywhere, MozBar) work on the same results page; our blocks do not touch them, and their
  links are not counted as organic.
- CSV from the context menu: the file is delivered through the popup (it opens automatically
  after the menu click), because the service worker has no context of its own for downloads.
- If auto index checking is off for the site, or the URL is not in the sitemap inventory, "to
  queue" answers with the reason for refusal. That is more honest than silently pretending to
  work.
