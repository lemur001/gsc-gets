import { prisma } from "@/lib/prisma";

const hostOf = (raw: string): string => {
  const v = raw.trim().replace(/^sc-domain:/i, "");
  try { return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return ""; }
};

/**
 * A share-link guest may only ask about the site the link was issued for. Engine routes take a
 * free-form `siteUrl` next to the share-checked `siteId`; this confirms the two name the same
 * host, so one site's share link cannot read another property on the owner's account.
 */
export async function siteUrlMatchesSite(siteId: string, siteUrl: string): Promise<boolean> {
  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { url: true } }).catch(() => null);
  if (!site) return false;
  const want = hostOf(site.url);
  return !!want && hostOf(siteUrl) === want;
}
