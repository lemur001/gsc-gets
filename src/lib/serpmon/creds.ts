// SERP Monitor — which SERP source a run uses, resolved server-side.
//
// A-Parser stays first when it is configured (self-hosted, no per-request cost). Without it the
// monitor falls back to a metered API key saved in Settings → SERP & scraping: Serper first,
// then DataForSEO. Both go through the same `runSerp` adapters the Rank Tracker uses.

import { getUserSettings } from "@/lib/mcp/shared";
import { getAparserServerCreds, type ServerAparserCreds } from "@/lib/seo/aparserServerCreds";

export type SerpmonProvider = "aparser" | "serper" | "dataforseo";

export type SerpmonCreds = Omit<ServerAparserCreds, "source"> & {
  provider: SerpmonProvider;
  source?: ServerAparserCreds["source"];
};

/** Deepest top-N each provider can deliver per keyword (Serper paginates at most 5 pages). */
export const SERPMON_PROVIDER_MAX_DEPTH: Record<SerpmonProvider, number> = {
  aparser: 100,
  serper: 50,
  dataforseo: 100,
};

const METERED: SerpmonProvider[] = ["serper", "dataforseo"];

/** Metered key only, no A-Parser probe — cheap enough for a page load. */
async function meteredCreds(userId: string): Promise<SerpmonCreds | null> {
  const s = await getUserSettings(userId).catch(() => ({} as Record<string, unknown>));
  for (const provider of METERED) {
    const key = String(s[`seoKey_${provider}`] ?? "").trim();
    if (key) return { provider, baseUrl: "", password: key };
  }
  return null;
}

/**
 * The source a run should use, or null when nothing usable is configured. `metered: false`
 * (a run nobody with spending rights asked for) never falls back to a paid API key.
 */
export async function getSerpmonCreds(userId: string, opts: { metered?: boolean } = {}): Promise<SerpmonCreds | null> {
  const ap = await getAparserServerCreds(userId);
  if (ap) return { ...ap, provider: "aparser" };
  return opts.metered === false ? null : meteredCreds(userId);
}

export const isMeteredProvider = (provider: SerpmonProvider | null): boolean =>
  !!provider && METERED.includes(provider);

/**
 * Scheduled runs only use a paid key (Serper, DataForSEO) when the operator opts in, so a
 * project left on a schedule cannot quietly drain credits.
 */
export const scheduledMeteredAllowed = (): boolean =>
  /^(1|true|yes|on)$/i.test(String(process.env.GSCGETS_SERPMON_SCHEDULED_PAID ?? "").trim());

/** Name of the configured source for the UI, without pinging A-Parser. */
export async function serpmonProviderName(userId: string): Promise<SerpmonProvider | null> {
  const s = await getUserSettings(userId).catch(() => ({} as Record<string, unknown>));
  const hasAparser = (!!String(s.seoBaseUrl_aparser ?? "").trim() || !!process.env.GSCGETS_APARSER_BASE_URL)
    && (!!String(s.seoKey_aparser ?? "").trim() || !!process.env.GSCGETS_APARSER_PASSWORD);
  if (hasAparser) return "aparser";
  return (await meteredCreds(userId))?.provider ?? null;
}
