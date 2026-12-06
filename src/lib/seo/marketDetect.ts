// Fill in each site's country (detectedMarket) from its own Search Console data: the country
// with the most impressions over the last 90 days. That beats guessing from the domain, which a
// .com cannot answer at all. Free: it is one small Search Analytics call per site, at most once a
// month, and skipped for sites whose owner set the country by hand.

import { prisma } from "@/lib/prisma";
import { getUserGoogleAccounts, isoDaysAgo, queryGscWithStatus } from "@/lib/gscQuery";
import { ISO3_TO_ISO2 } from "@/lib/seo/market";

const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;
/** Below this many impressions the top country is noise, not a market. */
const MIN_IMPRESSIONS = 20;

/** Top country of a Search Analytics `country` breakdown, as a 2-letter code, or null. */
export function topCountry(rows: { keys?: (string | null)[] | null; impressions?: number | null }[]): string | null {
  let best: { code: string; impr: number } | null = null;
  for (const r of rows) {
    const code = ISO3_TO_ISO2[String(r.keys?.[0] ?? "").toLowerCase()];
    const impr = r.impressions ?? 0;
    if (code && (!best || impr > best.impr)) best = { code, impr };
  }
  return best && best.impr >= MIN_IMPRESSIONS ? best.code : null;
}

/** Store a detected country for one site (from data a caller already has). */
export async function saveDetectedMarket(siteId: string, code: string | null): Promise<void> {
  if (!code) return;
  await prisma.site.update({ where: { id: siteId }, data: { detectedMarket: code, detectedMarketAt: new Date() } }).catch(() => {});
}

/**
 * Detect the country for every site of `userId` that has no manual override and no recent
 * detection. Errors are swallowed per site: a property the account cannot read stays undetected.
 */
export async function detectMissingMarkets(userId: string): Promise<number> {
  const stale = new Date(Date.now() - REFRESH_MS);
  const sites = await prisma.site.findMany({
    where: {
      userId, archivedAt: null, market: null,
      OR: [{ detectedMarketAt: null }, { detectedMarketAt: { lt: stale } }],
    },
    select: { id: true, siteId: true },
  });
  if (!sites.length) return 0;
  const accounts = await getUserGoogleAccounts(userId);
  if (!accounts.length) return 0;

  let found = 0;
  for (const site of sites) {
    try {
      const { rows, failure } = await queryGscWithStatus(accounts, site.siteId, {
        startDate: isoDaysAgo(90), endDate: isoDaysAgo(2), dimensions: ["country"], rowLimit: 10,
      });
      if (failure) continue;
      const code = topCountry(rows);
      // Stamped even when nothing qualified, so a site with no traffic is not re-asked every run.
      await prisma.site.update({
        where: { id: site.id },
        data: { detectedMarketAt: new Date(), ...(code ? { detectedMarket: code } : {}) },
      });
      if (code) found++;
    } catch { /* next site */ }
  }
  return found;
}
