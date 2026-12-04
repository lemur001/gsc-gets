# Local SEO: local positions, business profile, NAP, directories, markup, GBP

This doc covers two features: **local positions in Rank Tracker** (a query by city or
coordinates, with the local pack place tracked separately) and the **Local module** (business
profile, NAP checks on the site and in directories, a LocalBusiness markup generator, and
Google Business Profile integration). The module is entered from the **Local** menu item.

## Local positions

The same query from the US and from Thessaloniki gives different results, and half of local
clicks come from the three places on the map (the local pack). Rank Tracker counts them as two
different numbers:

- `position`: organic only;
- `localPack` (1-3): the place in the pack.

The pack place is never written to `position`: charts, `bestPosition` and the `rank_drop` alert
depend on it.

**How to use.** When adding a keyword, set "City or coordinates" (for example
`Thessaloniki, Greece` or `40.5197,22.9709`; empty means the whole country, as before). The
city is part of the keyword's identity: the same query from Thessaloniki and from Athens is two
rows. For bulk input, use a `keyword,city` line.

**Providers.** The provider must support geo: Serper, DataForSEO or A-Parser. The others return
`location_unsupported` instead of silently substituting a country-wide result, and an
unrecognized city returns `location_unknown`. DataForSEO receives coordinates as
`location_coordinate` and the name as `location_name`.

**Matching to us:** first by domain (dot boundary, `www.` ignored), then by the name from the
business profile (Local) plus the host's brand words: diacritic folding plus Jaccard ≥ 0.6. For
a pack place, the name Google showed is also saved (`localPackTitle`).

**In the table and chart:** the Local pack column shows `#1-3` / "not in pack" / "no pack" /
"-" (the provider does not report). In the keyword history, the second axis is a step line of
the pack place, and "×" means checked but outside the top three. Change notifications are sent
once a day, with the `local` event.

A local keyword on A-Parser runs as a normal SE::Google scan (`SE::Google::Position` does not
accept geo).

## Business profile, NAP, directories, markup, GBP

The profile (**Local → Business profile**) is the source of truth for NAP, markup and GBP: the
schema.org type, address by fields, phone in E.164, hours by day, coordinates, sameAs, and
service areas. "Fill from site" parses the home page's JSON-LD/meta. The type MassageTherapist
does not exist in schema.org, so choose DaySpa/HealthAndBeautyBusiness.

**NAP check (free):** the home page, up to 10 contact pages, and the footer. Phones are
compared by E.164 digits, the address by folding plus Jaccard ≥ 0.7, and the name without legal
forms.

**Directories:** you enter links to your own listings, GSC Gets checks them against the profile
(weekly) and suggests where else to list (for GR: GBP, Facebook, Apple Business Connect, Bing
Places, xo.gr, vrisko.gr, 11888, TripAdvisor, Foursquare).

**Markup:** a LocalBusiness JSON-LD generator with validation against Google's requirements and
a comparison with the site.

**GBP.** Access to the Business Profile API is by Google application (until approved, the quota
is 0; the card explains this and shows no red errors). The connection uses a separate OAuth
scope, `business.manage`; add the redirect URI in Google Cloud (the card shows the exact
address). Reviews sync every 6 hours and can be answered from the UI; posts go draft → schedule
→ publication by the scheduler; photos use a public URL.

**MCP:** `get_local_profile`, `check_nap`.
