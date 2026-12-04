import assert from "node:assert/strict";
import test from "node:test";
import {
  LOGIN_ACCOUNT_FAILURES,
  LOGIN_ACCOUNT_GLOBAL_FAILURES,
  LOGIN_IP_FAILURES,
  LOGIN_WINDOW_MS,
  LoginAttemptLimiter,
  clientIpFromHeaders,
  normalizeLoginEmail,
} from "./loginRateLimit";

const MINUTE = 60_000;

test("the credentials lockout: 5 per address and account, 20 per IP, 100 per account, over 15 minutes", () => {
  assert.equal(LOGIN_ACCOUNT_FAILURES, 5);
  assert.equal(LOGIN_IP_FAILURES, 20);
  assert.equal(LOGIN_ACCOUNT_GLOBAL_FAILURES, 100);
  assert.equal(LOGIN_WINDOW_MS, 15 * MINUTE);
});

test("client IP trusts no header unless one is configured", () => {
  const headers = {
    "CF-Connecting-IP": "203.0.113.9",
    "X-Forwarded-For": "198.51.100.2, 10.0.0.1",
    "X-Real-IP": "192.0.2.5",
  };
  assert.equal(clientIpFromHeaders(headers, {}), "unknown");
  assert.equal(clientIpFromHeaders(headers, { GSCGETS_CLIENT_IP_HEADER: "cf-connecting-ip" }), "203.0.113.9");
  assert.equal(clientIpFromHeaders(headers, { GSCGETS_CLIENT_IP_HEADER: "x-real-ip" }), "192.0.2.5");
  assert.equal(clientIpFromHeaders({ "cf-connecting-ip": "bad value" }, { GSCGETS_CLIENT_IP_HEADER: "cf-connecting-ip" }), "unknown");
});

test("five wrong passwords lock that account from that address only", () => {
  const clock = { now: 1_000_000 };
  const limiter = new LoginAttemptLimiter({ now: () => clock.now });
  for (let i = 0; i < LOGIN_ACCOUNT_FAILURES; i++) {
    const attempt = limiter.begin("203.0.113.1", "Owner@Example.com");
    assert.equal(attempt.allowed, true, `attempt ${i + 1}`);
  }
  const locked = limiter.begin("203.0.113.1", "owner@example.com");
  assert.equal(locked.allowed, false);
  assert.equal(locked.scope, "account");
  assert.equal(locked.stamp, null);
  assert.ok(locked.retryAfterMs > 0);

  // A stranger guessing the owner's email cannot lock the owner out from another address.
  assert.equal(limiter.begin("198.51.100.50", "owner@example.com").allowed, true);

  // A refusal must not push the window out. One millisecond after it expires, a guess is allowed.
  clock.now += LOGIN_WINDOW_MS + 1;
  assert.equal(limiter.begin("203.0.113.1", "owner@example.com").allowed, true);
});

test("an account has a ceiling across all addresses", () => {
  const limiter = new LoginAttemptLimiter({ accountFailures: 5, accountGlobalFailures: 6, now: () => 2_000_000 });
  for (let i = 0; i < 6; i++) assert.equal(limiter.begin(`203.0.113.${i + 1}`, "owner@example.com").allowed, true);
  const locked = limiter.begin("198.51.100.77", "owner@example.com");
  assert.equal(locked.allowed, false);
  assert.equal(locked.scope, "account");
});

test("twenty failures from one IP lock that address across accounts", () => {
  const limiter = new LoginAttemptLimiter({ now: () => 5_000_000 });
  for (let i = 0; i < LOGIN_IP_FAILURES; i++) {
    assert.equal(limiter.begin("203.0.113.9", `user${i}@example.com`).allowed, true);
  }
  const locked = limiter.begin("203.0.113.9", "fresh@example.com");
  assert.equal(locked.allowed, false);
  assert.equal(locked.scope, "ip");
  // A different address still has its own budget for that fresh account.
  assert.equal(limiter.begin("198.51.100.9", "fresh@example.com").allowed, true);
});

test("a correct password clears the account but not other failures from the same IP", () => {
  const limiter = new LoginAttemptLimiter({ accountFailures: 3, ipFailures: 10, now: () => 8_000_000 });
  assert.equal(limiter.begin("203.0.113.1", "a@example.com").allowed, true);
  assert.equal(limiter.begin("203.0.113.1", "a@example.com").allowed, true);
  const reserved = limiter.begin("203.0.113.1", "owner@example.com");
  assert.equal(reserved.allowed, true);
  limiter.succeed("203.0.113.1", "owner@example.com", reserved.stamp!);

  // The account starts over. The IP still remembers the two earlier failures plus nothing for
  // the success — nine of its ten slots remain, and the two account failures are gone.
  assert.equal(limiter.begin("203.0.113.1", "owner@example.com").allowed, true);
  assert.equal(limiter.begin("203.0.113.1", "owner@example.com").allowed, true);
  assert.equal(limiter.begin("203.0.113.1", "owner@example.com").allowed, true);
  assert.equal(limiter.begin("203.0.113.1", "owner@example.com").scope, "account");
});

test("reservations count before the password check, so parallel guesses share one budget", () => {
  const limiter = new LoginAttemptLimiter({ accountFailures: 2, now: () => 9_000_000 });
  const first = limiter.begin("203.0.113.1", "a@example.com");
  const second = limiter.begin("203.0.113.1", "a@example.com");
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(limiter.begin("203.0.113.1", "a@example.com").allowed, false);
});

test("without a trustworthy address, failures on other accounts never lock everyone out", () => {
  const limiter = new LoginAttemptLimiter({ ipFailures: 2, accountFailures: 10, now: () => 3_000_000 });
  for (let i = 0; i < 50; i++) limiter.begin("unknown", `stranger${i}@example.com`);
  assert.equal(limiter.begin("unknown", "owner@example.com").allowed, true);
  // The account itself is still limited, at the per-IP budget.
  assert.equal(limiter.begin("unknown", "owner@example.com").allowed, true);
  assert.equal(limiter.begin("unknown", "owner@example.com").scope, "account");
});

test("normalizeLoginEmail folds case and drops surrounding space", () => {
  assert.equal(normalizeLoginEmail("  Owner@Example.com "), "owner@example.com");
});

test("an address that signed in before is not locked out by a flood from other addresses", () => {
  const limiter = new LoginAttemptLimiter({ accountGlobalFailures: 3, now: () => 4_000_000 });
  const ok = limiter.begin("203.0.113.7", "owner@example.com");
  limiter.succeed("203.0.113.7", "owner@example.com", ok.stamp!);
  for (let i = 0; i < 3; i++) limiter.begin(`198.51.100.${i + 1}`, "owner@example.com");
  assert.equal(limiter.begin("198.51.100.99", "owner@example.com").allowed, false);
  assert.equal(limiter.begin("203.0.113.7", "owner@example.com").allowed, true);
});
