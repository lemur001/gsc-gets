"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { TrendingUp, Globe, Shield, Moon, Sun, Eye, EyeOff } from "lucide-react";
import { useTheme } from "@/lib/ThemeContext";
import { useLanguage } from "@/lib/i18n/LanguageProvider";

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
      <path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" fill="#34A853"/>
      <path d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.347 6.175 0 7.548 0 9s.348 2.825.957 4.039l3.007-2.332z" fill="#FBBC05"/>
      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 7.293C4.672 5.166 6.656 3.58 9 3.58z" fill="#EA4335"/>
    </svg>
  );
}

const content = {
  en: {
    tagline: "Your personal",
    highlight: "Search Console",
    tagline2: "command center",
    sub: "All your Google accounts, all your sites — one clean dashboard. No limits, no noise, no subscription.",
    features: [
      { title: "All accounts in one place", desc: "Connect multiple Google accounts and see all your GSC properties on a single dashboard." },
      { title: "Traffic at a glance", desc: "Sparkline charts for every site. Instantly spot winners, drops, and trends." },
      { title: "Your data, your server", desc: "Self-hosted. Your Search Console data never leaves your VPS." },
    ],
    getStarted: "Get started",
    signInSub: "Sign in with your Google account. The first account becomes the owner of this dashboard.",
    signIn: "Sign in with Google",
    signInSubOwner: "Sign in with your email and password. Google stays connected for Search Console and Analytics data.",
    signInSubBoth: "Sign in with the owner's Google account. Team members sign in with a password.",
    errBootstrapEmail: "This Google account may not set up this instance — it is not listed in GSCGETS_OWNER_EMAIL.",
    errBootstrapUnconfigured: "This instance has no owner yet. Set OWNER_EMAIL and OWNER_PASSWORD (or GSCGETS_OWNER_EMAIL) and restart, or run scripts/create-owner.mjs.",
    errUnavailable: "Sign-in is temporarily unavailable: the database did not answer. Try again in a moment.",
    bullets: ["Google connects your Search Console and Analytics data", "Connect multiple Google accounts", "Self-hosted on your VPS"],
  },
};

const featureIcons = [
  <Globe size={18} key="globe" />,
  <TrendingUp size={18} key="trend" />,
  <Shield size={18} key="shield" />,
];

export default function LoginPage() {
  const { dark, setDark } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const c = content[language];

  // Which doors are open. The server enforces the same rule in the NextAuth `signIn` callback, so
  // this only decides what the page offers: until the answer arrives nothing is offered, which avoids
  // flashing a Google button that the next frame takes away.
  //
  // The `?error=` notice is read in the same callback, after mount rather than during render: the
  // server has no URL to read, and a notice present only on the client is a hydration mismatch.
  const [doors, setDoors] = useState<{ ownerExists: boolean; google: boolean; password: boolean } | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const settle = (body: { ownerExists: boolean; google: boolean; password: boolean }) => {
      if (!live) return;
      setDoors(body);
      setReason(new URLSearchParams(window.location.search).get("error"));
    };
    fetch("/api/auth/login-options", { cache: "no-store" })
      .then(res => res.ok ? res.json() : Promise.reject(new Error(String(res.status))))
      .then(settle)
      // Unknown state: offer both and let the server refuse.
      .catch(() => settle({ ownerExists: true, google: true, password: true }));
    return () => { live = false; };
  }, []);
  const pageNotice = reason === "bootstrap_email" ? c.errBootstrapEmail : reason === "bootstrap_unconfigured" ? c.errBootstrapUnconfigured : reason === "unavailable" ? c.errUnavailable : null;
  const subtitle = !doors ? "" : !doors.ownerExists ? c.signInSub : doors.google ? c.signInSubBoth : c.signInSubOwner;

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      background: "var(--color-bg)",
      overflow: "hidden",
      position: "relative",
    }}>
      {/* ── Top-right controls ── */}
      <div style={{
        position: "fixed", top: "16px", right: "20px",
        display: "flex", alignItems: "center", gap: "8px",
        zIndex: 10,
      }}>
        {/* Theme toggle */}
        <button
          onClick={() => setDark(!dark)}
          style={{
            display: "flex", alignItems: "center", gap: "6px",
            padding: "6px 12px",
            background: "var(--color-card)",
            border: "1px solid var(--color-border)",
            borderRadius: "8px",
            fontSize: "12px", fontWeight: 600,
            color: "var(--color-text-secondary)",
            cursor: "pointer", transition: "all 0.15s",
          }}
          onMouseOver={e => e.currentTarget.style.borderColor = "var(--color-accent-purple)"}
          onMouseOut={e => e.currentTarget.style.borderColor = "var(--color-border)"}
        >
          {dark
            ? <><Sun size={13} /> Light</>
            : <><Moon size={13} /> Dark</>}
        </button>
      </div>

      {/* ── Left panel ── */}
      <div style={{
        flex: "1 1 55%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: "60px 64px",
        position: "relative",
      }}>
        {/* Background glow */}
        <div style={{
          position: "absolute", top: "10%", left: "-10%",
          width: "500px", height: "500px", borderRadius: "50%",
          background: "radial-gradient(ellipse, rgba(139,92,246,0.13) 0%, transparent 70%)",
          pointerEvents: "none",
        }} />

        {/* Logo */}
        <div style={{ marginBottom: "56px" }}>
          { }
          <img src="/logo.svg" alt="GSC Gets" height={36} style={{ display: "block" }} />
        </div>

        {/* Headline */}
        <h1 style={{
          fontSize: "48px", fontWeight: 800, lineHeight: 1.1,
          letterSpacing: "-0.04em", color: "var(--color-text-primary)",
          marginBottom: "20px", maxWidth: "480px",
        }}>
          {c.tagline}<br />
          <span style={{ color: "var(--color-accent-purple)" }}>{c.highlight}</span><br />
          {c.tagline2}
        </h1>
        <p style={{
          fontSize: "16px", color: "var(--color-text-secondary)",
          lineHeight: 1.7, marginBottom: "48px", maxWidth: "400px",
        }}>
          {c.sub}
        </p>

        {/* Features */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "420px" }}>
          {c.features.map((f, i) => (
            <div key={f.title} style={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
              <div style={{
                flexShrink: 0, width: "36px", height: "36px", borderRadius: "9px",
                background: "rgba(139,92,246,0.12)",
                border: "1px solid rgba(139,92,246,0.2)",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "var(--color-accent-purple)",
              }}>
                {featureIcons[i]}
              </div>
              <div>
                <div style={{ fontSize: "14px", fontWeight: 600, color: "var(--color-text-primary)", marginBottom: "2px" }}>
                  {f.title}
                </div>
                <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", lineHeight: 1.5 }}>
                  {f.desc}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Right panel ── */}
      <div style={{
        flex: "0 0 420px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "40px 48px",
        borderLeft: "1px solid var(--color-border)",
        background: "var(--color-card)",
        position: "relative",
      }}>
        <div style={{ width: "100%", maxWidth: "320px" }}>
          <h2 style={{ fontSize: "22px", fontWeight: 700, color: "var(--color-text-primary)", marginBottom: "8px" }}>
            {c.getStarted}
          </h2>
          <p style={{ fontSize: "13px", color: "var(--color-text-secondary)", marginBottom: "32px", lineHeight: 1.6 }}>
            {subtitle}
          </p>

          {pageNotice && <p style={{ margin: "-16px 0 16px", fontSize: 12, lineHeight: 1.5, color: "var(--color-accent-orange)" }}>{pageNotice}</p>}

          {!doors && <div style={{ height: "48px" }} />}

          {doors?.google && <button
            onClick={() => signIn("google", { callbackUrl: "/" })}
            style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: "12px",
              width: "100%", padding: "14px 20px",
              borderRadius: "10px",
              background: "#fff",
              color: "#1f2937",
              fontSize: "15px", fontWeight: 600,
              border: "none", cursor: "pointer",
              boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
              transition: "box-shadow 0.2s, transform 0.15s",
            }}
            onMouseOver={e => {
              e.currentTarget.style.boxShadow = "0 6px 20px rgba(0,0,0,0.3)";
              e.currentTarget.style.transform = "translateY(-1px)";
            }}
            onMouseOut={e => {
              e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.2)";
              e.currentTarget.style.transform = "translateY(0)";
            }}
          >
            <GoogleIcon />
            {c.signIn}
          </button>}

          {/* A fresh instance has no one who could sign in with a password yet. With Google closed
              the form is the only door, so it opens straight away. */}
          {doors?.password && <MemberSignIn t={t as (key: string) => string} passwordOnly={!doors.google} />}


          <div style={{ margin: "28px 0", height: "1px", background: "var(--color-border)" }} />

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {c.bullets.map(item => (
              <div key={item} style={{ fontSize: "12px", color: "var(--color-text-secondary)", display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ color: "var(--color-accent-green)", fontSize: "14px" }}>✓</span>
                {item}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}


/**
 * Password sign-in — for team members always, and for the owner once they have set a password.
 * Collapsed under the Google button while Google is still a login (an owner without a password);
 * open on its own once Google is closed, because then it is the only way in. A member's account has
 * no Google connection at all, on purpose: their own Search Console properties must not end up in
 * someone else's workspace.
 */
function MemberSignIn({ t, passwordOnly }: { t: (key: string) => string; passwordOnly: boolean }) {
  const reason = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("error");
  const [open, setOpen] = useState(passwordOnly || reason === "use_password" || reason === "owner_only");
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Show/hide for the password field: a typo you cannot see is undiagnosable, and the fix
  // (reset on the server) costs minutes — the eye costs one click.
  const [reveal, setReveal] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    const result = await signIn("credentials", { ...form, redirect: false });
    setBusy(false);
    if (result?.error) { setError("invalid"); return; }
    window.location.assign(`${window.location.origin}/`);
  }

  const notice = reason === "use_password" ? t("loginErrorUsePassword")
    : reason === "owner_only" ? t("loginErrorOwnerOnly") : null;

  if (!open) {
    return <>
      {notice && <p style={{ marginTop: 12, fontSize: 12, lineHeight: 1.5, color: "var(--color-accent-orange)", textAlign: "center" }}>{notice}</p>}
      <button
      onClick={() => setOpen(true)}
      style={{ display: "block", width: "100%", marginTop: "13px", background: "transparent", border: 0, color: "var(--color-accent-blue)", fontSize: "12px", fontWeight: 650, cursor: "pointer" }}
      >{t("loginMemberToggle")}</button>
    </>;
  }

  return <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: passwordOnly ? 0 : 14 }}>
    {notice && <span style={{ fontSize: 12, lineHeight: 1.5, color: "var(--color-accent-orange)" }}>{notice}</span>}
    <input
      className="tool-input" type="email" required autoComplete="username" placeholder={t("teamEmail")}
      value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
    />
    <div style={{ position: "relative" }}>
      <input
        className="tool-input" type={reveal ? "text" : "password"} required autoComplete="current-password" placeholder={t("teamPassword")}
        value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
        style={{ paddingRight: 38 }}
      />
      <button type="button" onClick={() => setReveal(v => !v)} aria-label={reveal ? "hide password" : "show password"}
        title={reveal ? "hide password" : "show password"}
        style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", background: "transparent", border: 0, color: "var(--color-text-secondary)", cursor: "pointer", padding: 0 }}>
        {reveal ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
    {error && <span style={{ fontSize: 12, color: "var(--color-accent-red)" }}>{t("loginMemberFailed")}</span>}
    <button type="submit" disabled={busy} style={{ padding: "10px 14px", borderRadius: 9, border: 0, background: "var(--color-accent-blue)", color: "#fff", fontSize: 14, fontWeight: 650, cursor: "pointer" }}>
      {busy ? "…" : t("loginMemberSubmit")}
    </button>
    {!passwordOnly && <span style={{ fontSize: 11, color: "var(--color-text-secondary)", textAlign: "center" }}>{t("loginMemberHint")}</span>}
    {/* There is no mailer behind this login: a forgotten password is reset from the server
        console, and the form must say so instead of leaving the operator to guess. */}
    <span style={{ fontSize: 11, lineHeight: 1.5, color: "var(--color-text-tertiary)", textAlign: "center" }}>{t("loginMemberForgot")}</span>
  </form>;
}
