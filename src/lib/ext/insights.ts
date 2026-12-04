// wave-ext E2 — the panel's GSC Gets tab beyond GET /api/ext/page: the page's main GSC query,
// sitemap membership and the free meta suggestion.
//
// pageInsights is the DB-bound half (one call, local reads only). pickMainQuery is pure.
import { prisma } from "@/lib/prisma";
import { fitMetaLocal } from "@/lib/seo/metaFit";
import { pageMatchesQuery } from "@/lib/audit/queryAlign";
import { matchPortfolioSite, normalizePageUrl, urlVariants } from "@/lib/ext/urlMatch";
import { EXT_QUERY_WINDOW_DAYS, type InsightsRequest, type InsightsResponse } from "./types";

// ── pure (tested) ──

/** The page's main query: more clicks → more impressions → lower position → alphabetical. */
export function pickMainQuery(rows: { query: string; clicks: number; impressions: number; position: number }[]):
  { query: string; clicks: number; impressions: number; position: number } | null {
  if (!rows.length) return null;
  let best: { query: string; clicks: number; impressions: number; position: number } | null = null;
  for (const r of rows) {
    const q = String(r.query ?? "").trim();
    if (!q) continue;
    const cur = {
      query: q,
      clicks: Number(r.clicks) || 0,
      impressions: Number(r.impressions) || 0,
      // position 0 is GSC's "no impression" artefact, not a rank — sort as the worst
      position: Number(r.position) || 0,
    };
    if (
      !best ||
      cur.clicks > best.clicks ||
      (cur.clicks === best.clicks && cur.impressions > best.impressions) ||
      (cur.clicks === best.clicks && cur.impressions === best.impressions &&
        (best.position === 0 ? Infinity : best.position) > (cur.position === 0 ? Infinity : cur.position)) ||
      (cur.clicks === best.clicks && cur.impressions === best.impressions && cur.position === best.position &&
        cur.query.localeCompare(best.query) < 0)
    ) {
      best = cur;
    }
  }
  return best;
}

// ── DB-bound ──

/** Everything the panel's GSC Gets tab needs beyond GET /api/ext/page. Local reads only. */
export async function pageInsights(userId: string, req: InsightsRequest): Promise<InsightsResponse> {
  const nu = normalizePageUrl(req.url);
  if (!nu) {
    return {
      inPortfolio: false, mainQuery: null, titleMatchesMainQuery: null, inSitemap: null,
      meta: { title: null, description: null }, footprint: [],
    };
  }

  const sites = await prisma.site.findMany({
    where: { userId },
    select: { id: true, siteId: true, url: true, brandedKeywords: true },
  });
  const site = matchPortfolioSite(sites, nu);
  if (!site) {
    return {
      inPortfolio: false, mainQuery: null, titleMatchesMainQuery: null, inSitemap: null,
      meta: { title: null, description: null }, footprint: [],
    };
  }

  const variants = urlVariants(nu);
  const since = new Date(Date.now() - EXT_QUERY_WINDOW_DAYS * 86_400_000);

  // ── the main query: DailyMetric rows of this page grouped by query, exactly like page/route.ts
  const rows = await prisma.dailyMetric.findMany({
    where: { siteId: site.id, url: { in: variants }, date: { gte: since }, query: { not: "" } },
    select: { query: true, clicks: true, impressions: true, position: true },
  });
  const byQuery = new Map<string, { clicks: number; impressions: number; posSum: number; n: number }>();
  for (const r of rows) {
    if (!r.query) continue;
    const cur = byQuery.get(r.query) ?? { clicks: 0, impressions: 0, posSum: 0, n: 0 };
    cur.clicks += r.clicks;
    cur.impressions += r.impressions;
    cur.posSum += r.position;
    cur.n++;
    byQuery.set(r.query, cur);
  }
  const mainQuery = pickMainQuery(
    [...byQuery.entries()].map(([query, v]) => ({
      query, clicks: v.clicks, impressions: v.impressions, position: Math.round((v.posSum / v.n) * 10) / 10,
    })),
  );

  // ── does the page name its main query? Same rule as the audit's title_query_mismatch.
  const titleMatchesMainQuery = mainQuery
    ? pageMatchesQuery(String(req.title ?? ""), String(req.h1 ?? ""), mainQuery.query)
    : null;

  // ── sitemap membership: true/false when the site has an inventory at all, null otherwise
  const [exact, anyInventory] = await Promise.all([
    prisma.sitemapUrl.findFirst({
      where: { siteId: site.id, url: { in: variants }, inventoryStatus: "active" },
      select: { id: true },
    }),
    prisma.sitemapUrl.findFirst({
      where: { siteId: site.id, inventoryStatus: "active" },
      select: { id: true },
    }),
  ]);
  const inSitemap = exact ? true : anyInventory ? false : null;

  // ── free meta suggestion: code-only, never an LLM call from here
  let meta: InsightsResponse["meta"] = { title: null, description: null };
  if (mainQuery) {
    const t = fitMetaLocal("title", String(req.title ?? ""), [], mainQuery.query);
    const d = fitMetaLocal("description", String(req.description ?? ""), [], mainQuery.query);
    meta = { title: t.inBand ? null : t, description: d.inBand ? null : d };
  }

  return { inPortfolio: true, mainQuery, titleMatchesMainQuery, inSitemap, meta, footprint: [] };
}
