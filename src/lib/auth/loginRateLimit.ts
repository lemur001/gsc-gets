// Credentials sign-in lockout for a single Node process.
//
// NextAuth's credentials `authorize` is the only place a password is checked, and it had no
// limit. The client address comes from whichever header the deployment's proxy sets
// (GSCGETS_CLIENT_IP_HEADER, see src/lib/security/clientIp.ts); a header the proxy does not
// overwrite is one the client can forge, so on an instance without that variable every client
// is "unknown" and only the per-account bucket applies (see `begin`).
//
// State lives in the process. A restart clears it, which is the same trade the extension and
// the public widget already make, and this app cannot run more than one process against SQLite.
// Failed attempts are reserved synchronously, before `bcrypt`, so two in-flight guesses cannot
// both slip through the threshold. A successful password drops that account's failures (the
// owner who just remembered it is not still one typo from a lockout) but only the one IP stamp
// for that success, so other failures from the same address stay counted.

/** Failures per (address, account). Locking the owner out takes this many from every address. */
export const LOGIN_ACCOUNT_FAILURES = 5;
export const LOGIN_IP_FAILURES = 20;
/** Failures per account across all addresses: the cap on distributed guessing. */
export const LOGIN_ACCOUNT_GLOBAL_FAILURES = 100;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

const MAX_KEYS = 10_000;

export interface LoginAttempt {
  allowed: boolean;
  /** Which bucket refused the attempt. Null when it was allowed. */
  scope: "ip" | "account" | null;
  retryAfterMs: number;
  /**
   * Set when the attempt was reserved. Pass it to `succeed` so a correct password does not
   * consume the IP budget. Null when the attempt was refused.
   */
  stamp: number | null;
}

export interface LoginLimiterOptions {
  accountFailures?: number;
  ipFailures?: number;
  accountGlobalFailures?: number;
  windowMs?: number;
  now?: () => number;
}

export function normalizeLoginEmail(email: string): string {
  return email.trim().toLowerCase().slice(0, 320);
}

// The address a credentials attempt is counted against. Which header is trustworthy depends on the
// deployment, so the logic lives in src/lib/security/clientIp.ts (GSCGETS_CLIENT_IP_HEADER) and is
// shared with the public widget's limits; re-exported here for existing callers.
export { clientIpFromHeaders } from "@/lib/security/clientIp";

export class LoginAttemptLimiter {
  private readonly buckets = new Map<string, number[]>();
  /** (address, account) pairs that have signed in successfully: exempt from the account-wide
   *  ceiling, so a flood from other addresses cannot lock the owner out of their usual one. */
  private readonly trusted = new Set<string>();
  private readonly accountFailures: number;
  private readonly ipFailures: number;
  private readonly accountGlobalFailures: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(options: LoginLimiterOptions = {}) {
    this.accountFailures = options.accountFailures ?? LOGIN_ACCOUNT_FAILURES;
    this.ipFailures = options.ipFailures ?? LOGIN_IP_FAILURES;
    this.accountGlobalFailures = options.accountGlobalFailures ?? LOGIN_ACCOUNT_GLOBAL_FAILURES;
    this.windowMs = options.windowMs ?? LOGIN_WINDOW_MS;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Reserve one attempt, or refuse it.
   *
   * With a known address, three buckets apply: (address, account), address, and the account
   * across all addresses. A stranger who knows the owner's email locks out only their own address
   * with the first two. The account-wide ceiling (100) can still be hit by a flood from many
   * addresses, so an address that has signed in to that account before is exempt from it. With no trustworthy address ("unknown": a proxy in front and no
   * GSCGETS_CLIENT_IP_HEADER) every client looks the same, so there is no shared address bucket
   * (it would let anyone lock out every login) and the account bucket allows `ipFailures`.
   *
   * A refusal does not add another stamp, so the window expires on its own.
   */
  begin(ip: string, email: string): LoginAttempt {
    const now = this.now();
    this.prune(now);
    const checks = this.bucketsFor(ip, email);

    for (const check of checks) {
      const list = this.live(check.key, now);
      if (list.length >= check.limit) {
        return { allowed: false, scope: check.scope, retryAfterMs: this.retryAfter(list, now), stamp: null };
      }
    }

    const stamp = now;
    for (const check of checks) this.push(check.key, stamp, now);
    return { allowed: true, scope: null, retryAfterMs: 0, stamp };
  }

  /** A correct password. Clears that account's failures; removes only this attempt from the address bucket. */
  succeed(ip: string, email: string, stamp: number): void {
    const address = ip.trim().slice(0, 128);
    const account = normalizeLoginEmail(email);
    if (address && address !== "unknown" && account) {
      this.trusted.add(`${address}|${account}`);
      if (this.trusted.size > MAX_KEYS) this.trusted.delete(this.trusted.values().next().value as string);
    }
    for (const check of this.bucketsFor(ip, email)) {
      if (check.scope === "account") { this.buckets.delete(check.key); continue; }
      const list = this.buckets.get(check.key);
      if (!list) continue;
      const index = list.indexOf(stamp);
      if (index >= 0) list.splice(index, 1);
      if (!list.length) this.buckets.delete(check.key);
    }
  }

  private bucketsFor(ip: string, email: string): { key: string; limit: number; scope: "ip" | "account" }[] {
    const address = ip.trim().slice(0, 128);
    const known = !!address && address !== "unknown";
    const account = normalizeLoginEmail(email);
    const out: { key: string; limit: number; scope: "ip" | "account" }[] = [];
    if (known) out.push({ key: `ip:${address}`, limit: this.ipFailures, scope: "ip" });
    if (account) {
      if (known) {
        out.push({ key: `pair:${address}|${account}`, limit: this.accountFailures, scope: "account" });
        if (!this.trusted.has(`${address}|${account}`)) {
          out.push({ key: `acct:${account}`, limit: this.accountGlobalFailures, scope: "account" });
        }
      } else {
        out.push({ key: `acct-unknown:${account}`, limit: this.ipFailures, scope: "account" });
      }
    }
    return out;
  }

  private live(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    const list = (this.buckets.get(key) ?? []).filter(stamp => stamp > cutoff);
    if (list.length) this.buckets.set(key, list);
    else this.buckets.delete(key);
    return list;
  }

  private push(key: string, stamp: number, now: number): void {
    const list = this.live(key, now);
    list.push(stamp);
    // Re-inserted, so the map's order is last use and overflow evicts the stalest bucket, not
    // the oldest-created one (which an attacker could otherwise push out on purpose).
    this.buckets.delete(key);
    this.buckets.set(key, list);
  }

  private retryAfter(list: number[], now: number): number {
    const oldest = list.reduce((min, stamp) => Math.min(min, stamp), now);
    return Math.max(1, oldest + this.windowMs - now);
  }

  private prune(now: number): void {
    const cutoff = now - this.windowMs;
    for (const [key, list] of this.buckets) {
      const alive = list.filter(stamp => stamp > cutoff);
      if (alive.length) this.buckets.set(key, alive);
      else this.buckets.delete(key);
    }
    if (this.buckets.size <= MAX_KEYS) return;
    const drop = this.buckets.size - MAX_KEYS;
    let removed = 0;
    for (const key of this.buckets.keys()) {
      this.buckets.delete(key);
      if (++removed >= drop) break;
    }
  }
}

/** The limiter `authorize` uses. One per process. */
export const loginAttempts = new LoginAttemptLimiter();
