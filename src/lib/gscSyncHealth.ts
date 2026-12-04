// What a GSC sync failure means to a person, and when to say so.
//
// `invalid_grant` used to be counted (`accountErrors=1`) and then shown as a finished
// sync: the button went green, or the banner said the run "completed with errors" and
// pointed at the server log. The refresh token was already dead, and the dashboard
// looked fine for days. This module is the vocabulary for that — no database, so the
// UI, the cron and the tests share one definition.

export type SyncFailureKind = "reauth" | "quota" | "network" | "other";

export type SyncHealthState = {
  consecutiveFailures: number;
  /** True after the streak alert was actually delivered. Stops a daily repeat. */
  alerted: boolean;
};

export type SyncErrorLike = {
  error?: string;
  needsReauth?: boolean;
  kind?: SyncFailureKind;
  site?: string;
};

/** 48 hours. Older than this — or never — is a warning. Equal to 48h is still fresh. */
export const GSC_SYNC_STALE_MS = 48 * 60 * 60 * 1000;


const REAUTH_RE =
  /invalid_grant|invalid_rapt|token has been expired or revoked|token.*expired|token.*revoked|invalid.*token|unauthorized|insufficient.*(permission|scope)|access.?denied/i;
const QUOTA_RE = /quota|rate.?limit|too many requests|\b429\b/i;
const NETWORK_RE =
  /ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|fetch failed|network|socket hang up|\b502\b|\b503\b|\b504\b/i;

/**
 * One string from a Google client error.
 *
 * `googleapis` often puts `invalid_grant` on `response.data.error` while `message` is
 * only "Request failed with status code 400". Matching the message alone misses the
 * revoked refresh token and the UI falls through to "completed".
 */
export function errorText(err: unknown): string {
  if (err == null) return "";
  if (typeof err === "string") return err;
  const e = err as {
    message?: string;
    error?: string;
    error_description?: string;
    response?: { data?: { error?: unknown; error_description?: string } };
  };
  const data = e.response?.data;
  const nested = data?.error;
  const nestedText =
    typeof nested === "string"
      ? nested
      : nested && typeof nested === "object" && "message" in nested
        ? String((nested as { message?: unknown }).message ?? "")
        : "";
  return [e.message, e.error, e.error_description, nestedText, data?.error_description]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");
}

export function classifySyncError(message: string): SyncFailureKind {
  if (REAUTH_RE.test(message)) return "reauth";
  if (QUOTA_RE.test(message)) return "quota";
  if (NETWORK_RE.test(message)) return "network";
  return "other";
}

/** A single line safe to store. Known failures become a fixed sentence, not the stack. */
export function sanitizeSyncError(message: string): string {
  const kind = classifySyncError(message);
  if (kind === "reauth") return "Google authorization expired or was revoked.";
  if (kind === "quota") return "Google Search Console quota was exceeded.";
  if (kind === "network") return "Network error while contacting Google.";
  const first = message
    .split("\n")
    .map(line => line.trim())
    .find(line => line.length > 0 && !/^at\s+/.test(line));
  const line = (first ?? "Sync failed.").replace(/\s+at\s+\S+:\d+:\d+.*$/, "");
  return line.slice(0, 160) || "Sync failed.";
}

export function summarizeSyncFailure(result: {
  accountErrors?: SyncErrorLike[] | null;
  siteErrors?: SyncErrorLike[] | null;
}): { needsReauth: boolean; failureKind: SyncFailureKind | null; sites: string[] } {
  const accounts = result.accountErrors ?? [];
  const sites = result.siteErrors ?? [];
  const kinds: SyncFailureKind[] = [
    ...accounts.map(e => e.kind ?? (e.needsReauth ? "reauth" : classifySyncError(e.error ?? ""))),
    ...sites.map(e => e.kind ?? classifySyncError(e.error ?? "")),
  ];
  const rank: Record<SyncFailureKind, number> = { reauth: 0, quota: 1, network: 2, other: 3 };
  kinds.sort((a, b) => rank[a] - rank[b]);
  const failureKind = kinds[0] ?? null;
  const needsReauth = failureKind === "reauth" || accounts.some(e => e.needsReauth);
  const names = sites.map(e => e.site).filter((s): s is string => !!s);
  return { needsReauth, failureKind, sites: names };
}

export function scheduledRunFailed(result: {
  accountErrors?: readonly unknown[] | null;
  siteErrors?: readonly unknown[] | null;
} | null | undefined): boolean {
  if (!result) return false;
  return (result.accountErrors?.length ?? 0) > 0 || (result.siteErrors?.length ?? 0) > 0;
}

/**
 * One alert per failure streak, on the second consecutive scheduled failure.
 * A later failure in the same streak does not send again. Success clears the streak
 * and, if an alert went out, asks for a single recovery note.
 */
export function nextSyncHealth(prev: SyncHealthState, failed: boolean): {
  health: SyncHealthState;
  sendAlert: boolean;
  sendRecovery: boolean;
} {
  if (!failed) {
    return {
      health: { consecutiveFailures: 0, alerted: false },
      sendAlert: false,
      sendRecovery: prev.alerted,
    };
  }
  const consecutiveFailures = prev.consecutiveFailures + 1;
  const sendAlert = consecutiveFailures >= 2 && !prev.alerted;
  return {
    health: { consecutiveFailures, alerted: prev.alerted },
    sendAlert,
    sendRecovery: false,
  };
}

export type LastSuccessState = "never" | "stale" | "fresh";

/**
 * `now` is epoch ms. Null, blank, and unparseable timestamps are "never", not a dash.
 *
 * `staleAfterMs` defaults to the 48h site-card window (`GSC_SYNC_STALE_MS`). Rank checks
 * pass their own constant — keywords run every other day, so their badge goes yellow at
 * 72h. Omitting the argument leaves the site card exactly as it is.
 */
export function lastSuccessState(
  at: Date | string | null | undefined,
  now = Date.now(),
  staleAfterMs = GSC_SYNC_STALE_MS,
): LastSuccessState {
  if (at == null || at === "") return "never";
  const t = at instanceof Date ? at.getTime() : new Date(at).getTime();
  if (!Number.isFinite(t)) return "never";
  return now - t > staleAfterMs ? "stale" : "fresh";
}

/**
 * `MM-DD HH:mm` in the SERVER's local zone (the deployment's own clock — the one the
 * scheduler's cron hours belong to), or an explicit zone when a test pins one.
 * Hour "24" from some ICU builds is midnight.
 */
export function formatLastSuccessStamp(at: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find(p => p.type === type)?.value ?? "00";
  let hour = pick("hour");
  if (hour === "24") hour = "00";
  return `${pick("month")}-${pick("day")} ${hour}:${pick("minute")}`;
}

export type AlertLang = "en";

type AlertCopy = {
  failTitle: (n: number) => string;
  sites: (list: string) => string;
  noSites: string;
  reasonLabel: string;
  actionLabel: string;
  reason: Record<SyncFailureKind, string>;
  action: Record<SyncFailureKind, string>;
  recovered: string;
};

const ALERT: Record<AlertLang, AlertCopy> = {
  en: {
    failTitle: n => `*GSC Gets* scheduled sync failed ${n} times in a row.`,
    sites: list => `Sites: ${list}`,
    noSites: "Sites: none could be listed (account-level failure).",
    reasonLabel: "Cause",
    actionLabel: "What to do",
    reason: {
      reauth: "Google authorization has expired or the refresh token was revoked (invalid_grant).",
      quota: "Google Search Console quota was exceeded.",
      network: "The connection to Google failed.",
      other: "The sync did not finish.",
    },
    action: {
      reauth: "GSC Gets Gets, choose Re-authorize, sign in with Google and grant the full Search Console scope, then sync again.",
      quota: "Wait and let the next scheduled sync retry. If it keeps failing, check the Google Cloud quota.",
      network: "Check this server's connection to Google, then retry the sync.",
      other: "GSC Gets Gets and read the sync warning on the dashboard.",
    },
    recovered: "*GSC Gets* scheduled sync has recovered. Search Console data is syncing again.",
  },
};

export function normalizeAlertLang(_v: unknown): AlertLang {
  return "en";
}

function siteLine(copy: AlertCopy, sites: string[]): string {
  const unique = [...new Set(sites.map(s => s.trim()).filter(Boolean))];
  if (unique.length === 0) return copy.noSites;
  const sep = ", ";
  const shown = unique.slice(0, 15);
  const extra = unique.length > shown.length ? ` (+${unique.length - shown.length})` : "";
  return copy.sites(shown.join(sep) + extra);
}

export function formatSyncFailureAlert(
  lang: AlertLang,
  input: { sites: string[]; kind: SyncFailureKind; consecutive: number },
): string {
  const copy = ALERT[lang] ?? ALERT.en;
  const kind = input.kind;
  const label = (name: string, value: string) => `${name}: ${value}`;
  return [
    copy.failTitle(input.consecutive),
    "",
    siteLine(copy, input.sites),
    label(copy.reasonLabel, copy.reason[kind]),
    label(copy.actionLabel, copy.action[kind]),
  ].join("\n");
}

export function formatSyncRecoveryAlert(lang: AlertLang): string {
  return (ALERT[lang] ?? ALERT.en).recovered;
}
