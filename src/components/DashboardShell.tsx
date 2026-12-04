"use client";

import { usePathname, useRouter } from "next/navigation";
import PasswordChangeGate from "@/components/PasswordChangeGate";
import { useSession, signOut } from "next-auth/react";
import { useState, useEffect, useRef, Suspense } from "react";
import { LogOut, Globe, LayoutDashboard, TrendingUp, Anchor, BarChart2, Radar, Server, ClipboardCheck, Menu, Waves, FileText, ChevronDown, SearchCheck, Eye, Users, MapPin } from "lucide-react";
import { usePrivacy } from "@/lib/PrivacyContext";
import { useTheme } from "@/lib/ThemeContext";
import { useLayout } from "@/lib/LayoutContext";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { aparserConfiguredLocally, isAparserConfigured, resetAparserConfiguredCache } from "@/lib/seo/aparserConfigured";
import SchemaBanner from "@/components/SchemaBanner";
import SyncNowButton from "@/components/SyncNowButton";

// ─── Popup menu helpers ───────────────────────────────────────────────────────
function MenuItem({ icon, label, onClick }: { icon: string; label: string; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="menu-item" style={{
      display: "flex", alignItems: "center", gap: "10px",
      padding: "9px 16px", fontSize: "13px", color: "var(--color-text-secondary)",
      width: "100%", background: "transparent", border: "none", cursor: "pointer",
    }}>
      <span style={{ fontSize: "14px", width: "18px", textAlign: "center" }}>{icon}</span>
      {label}
    </button>
  );
}

// Small version footer for the user menu: package version and the checked-out commit.
function VersionInfo() {
  const [info, setInfo] = useState<null | { local?: string | null; version?: string }>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/system/version")
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!cancelled) setInfo(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return (
    <div style={{ padding: "8px 16px", fontSize: "11px", color: "var(--color-text-secondary)", display: "flex", alignItems: "center", gap: "6px" }}>
      <span style={{ fontWeight: 600 }}>Version</span>
      {info?.version && <span style={{ color: "var(--color-text-primary)", fontWeight: 700 }}>v{info.version}</span>}
      {info?.local && <code style={{ opacity: 0.7 }}>{info.local}</code>}
    </div>
  );
}

// ─── Navigation items ────────────────────────────────────────────────────────
/**
 * The item list is read by two components now — the horizontal bar and the mobile
 * sheet — so it lives in a hook instead of inside one of them. Duplicating ten
 * entries across two renderers is how a nav item ends up existing on desktop and
 * not on a phone.
 *
 * A-Parser is the only nav item that can be absent, and the reason is that it is the only one
 * that depends on hardware the app cannot provide. Everything else in this bar works out of
 * the box; a permanent eighth entry whose page can only ever say "not configured" costs every
 * user attention to buy nothing. It appears the moment a connection is saved.
 */
export interface NavItem {
  href: string;
  label: string;
  key: string;
  exact?: boolean;
  icon: React.ReactNode;
  /** Items sharing a group collapse into one dropdown in the top bar (and one titled section in
   *  the mobile sheet). Ungrouped items stay top-level. The group sits where its first item is. */
  group?: NavGroupKey;
}

type NavGroupKey = "analytics" | "health" | "rankings" | "clients";

// analytics: this instance's own GSC data; health: crawling, audits and indexing of your sites;
// rankings: SERP positions, competitors and local; clients: what goes out to customers.
const NAV_GROUPS: Record<NavGroupKey, { label: string; icon: React.ReactNode }> = {
  analytics: { label: "Analytics", icon: <TrendingUp size={14} /> },
  health: { label: "Site health", icon: <ClipboardCheck size={14} /> },
  rankings: { label: "Rankings", icon: <Waves size={14} /> },
  clients: { label: "Clients", icon: <FileText size={14} /> },
};

function useNavItems(): NavItem[] {
  const { t } = useLanguage();

  const [hasAparser, setHasAparser] = useState(false);
  useEffect(() => {
    let alive = true;
    const read = () => {
      // The local answer is synchronous, so a browser that has the settings renders the item
      // with no request and no flicker.
      const local = aparserConfiguredLocally();
      setHasAparser(local);
      if (local) return;
      // It is not, though, the only way an instance can be configured: the env vars win over the
      // settings value server-side, and a Docker deployment is told to use them. Asking the
      // server is what keeps the recommended setup from having an invisible menu entry.
      void isAparserConfigured().then(ok => { if (alive && ok) setHasAparser(true); });
    };
    read();
    // Settings write straight to localStorage; this is the same event SeoKeysSync fires after a
    // restore, so the item also appears on a machine that has just pulled the backup.
    const reread = () => { resetAparserConfiguredCache(); read(); };
    window.addEventListener("seo-keys-restored", reread);
    window.addEventListener("storage", reread);
    return () => {
      alive = false;
      window.removeEventListener("seo-keys-restored", reread);
      window.removeEventListener("storage", reread);
    };
  }, []);

  return [
    { href: "/", label: t("menuDashboard"), key: "sites", exact: true, icon: <LayoutDashboard size={14} /> },
    { href: "/striking", label: t("menuStriking"), key: "striking", icon: <TrendingUp size={14} />, group: "analytics" as const },
    { href: "/cannibalization", label: t("menuCannibalization"), key: "cannibalization", icon: <Anchor size={14} />, group: "analytics" as const },
    { href: "/decay", label: t("menuDecay"), key: "decay", icon: <BarChart2 size={14} />, group: "analytics" as const },
    { href: "/audits", label: t("menuAudits"), key: "audits", icon: <ClipboardCheck size={14} />, group: "health" as const },
    { href: "/crawler", label: t("crawlerNavTitle"), key: "crawler", icon: <Radar size={14} />, group: "health" as const },
    { href: "/index-check", label: t("icNavTitle"), key: "index-check", icon: <SearchCheck size={14} />, group: "health" as const },
    { href: "/hreflang", label: "Hreflang", key: "hreflang", icon: <Globe size={14} />, group: "health" as const },
    { href: "/googlebot", label: "Googlebot view", key: "googlebot", icon: <Eye size={14} />, group: "health" as const },
    { href: "/serp-monitor", label: t("serpmonNavTitle"), key: "serpmon", icon: <Waves size={14} />, group: "rankings" as const },
    { href: "/competitors", label: "Competitors", key: "competitors", icon: <Users size={14} />, group: "rankings" as const },
    { href: "/local", label: "Local SEO", key: "local", icon: <MapPin size={14} />, group: "rankings" as const },
    ...(hasAparser ? [{ href: "/aparser", label: t("aparserNavTitle"), key: "aparser", icon: <Server size={14} />, group: "rankings" as const }] : []),
    { href: "/reports", label: t("repNavTitle"), key: "reports", icon: <FileText size={14} />, group: "clients" as const },
  ];
}

function isNavActive(item: NavItem, pathname: string | null): boolean {
  return item.exact ? pathname === "/" : !!pathname?.startsWith(item.href);
}

function navAccent(_key: string): { color: string; bg: string } {
  return { color: "var(--color-accent-blue)", bg: "rgba(59,130,246,0.12)" };
}

// ─── NavLinks component for top navigation ────────────────────────────────────
type NavEntry =
  | { kind: "item"; item: NavItem }
  | { kind: "group"; key: NavGroupKey; items: NavItem[] };

/** Folds the flat list into top-level entries; a group takes the slot of its first item. */
function buildNavEntries(items: NavItem[]): NavEntry[] {
  const out: NavEntry[] = [];
  const seen = new Map<NavGroupKey, NavItem[]>();
  for (const item of items) {
    if (!item.group) { out.push({ kind: "item", item }); continue; }
    const bucket = seen.get(item.group);
    if (bucket) { bucket.push(item); continue; }
    const fresh = [item];
    seen.set(item.group, fresh);
    out.push({ kind: "group", key: item.group, items: fresh });
  }
  return out;
}

function navButtonStyle(isActive: boolean, color: string, bg: string): React.CSSProperties {
  return {
    display: "flex", alignItems: "center", gap: "6px",
    padding: "6px 12px", borderRadius: "8px",
    fontSize: "13px", fontWeight: isActive ? 700 : 500,
    cursor: "pointer", border: "none",
    color: isActive ? color : "var(--color-text-secondary)",
    background: isActive ? bg : "transparent",
    transition: "all 0.15s",
    whiteSpace: "nowrap",
  };
}

function NavLinks() {
  const router = useRouter();
  const pathname = usePathname();
  const items = useNavItems();
  const [openGroup, setOpenGroup] = useState<NavGroupKey | null>(null);
  const navRef = useRef<HTMLElement>(null);

  // Same render-time adjustment as NavBurger: a route change from anywhere closes the dropdown.
  const [menuPath, setMenuPath] = useState(pathname);
  if (pathname !== menuPath) {
    setMenuPath(pathname);
    if (openGroup) setOpenGroup(null);
  }

  // Outside click / Escape. A document listener rather than a full-screen backdrop, so a click
  // on a neighbouring group opens it straight away instead of first just closing this one.
  useEffect(() => {
    if (!openGroup) return;
    const onDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpenGroup(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenGroup(null); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openGroup]);

  const hoverOn = (active: boolean) => (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!active) e.currentTarget.style.background = "var(--color-card-hover)";
  };
  const hoverOff = (active: boolean) => (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!active) e.currentTarget.style.background = "transparent";
  };

  return (
    <nav className="nav-desktop" ref={navRef}>
      {buildNavEntries(items).map(entry => {
        if (entry.kind === "item") {
          const { item } = entry;
          const isActive = isNavActive(item, pathname);
          const { color, bg } = navAccent(item.key);
          return (
            <button
              key={item.href}
              onClick={() => router.push(item.href)}
              aria-current={isActive ? "page" : undefined}
              style={navButtonStyle(isActive, color, bg)}
              onMouseOver={hoverOn(isActive)}
              onMouseOut={hoverOff(isActive)}
            >
              {item.icon}
              {item.label}
            </button>
          );
        }

        const group = NAV_GROUPS[entry.key];
        const activeChild = entry.items.find(i => isNavActive(i, pathname));
        const isActive = !!activeChild;
        const { color, bg } = navAccent(activeChild?.key ?? "");
        const isOpen = openGroup === entry.key;
        return (
          <div key={entry.key} className="nav-group">
            <button
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={() => setOpenGroup(g => (g === entry.key ? null : entry.key))}
              style={navButtonStyle(isActive, color, bg)}
              onMouseOver={hoverOn(isActive)}
              onMouseOut={hoverOff(isActive)}
            >
              {activeChild ? activeChild.icon : group.icon}
              {group.label}
              <ChevronDown size={13} className="nav-chevron" data-open={isOpen} />
            </button>
            {isOpen && (
              <div className="nav-dropdown" role="menu">
                {entry.items.map(item => {
                  const childActive = isNavActive(item, pathname);
                  return (
                    <button
                      key={item.href}
                      role="menuitem"
                      className="nav-sheet-item"
                      data-active={childActive}
                      onClick={() => { setOpenGroup(null); router.push(item.href); }}
                    >
                      {item.icon}
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

// ─── Burger + sheet for narrow viewports ──────────────────────────────────────
/**
 * Both this and NavLinks are always in the DOM; `.nav-burger` / `.nav-desktop` in
 * globals.css decide which one is visible. Nothing here measures the viewport, so
 * the server and the first client render agree.
 */
function NavBurger() {
  const router = useRouter();
  const pathname = usePathname();
  const items = useNavItems();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  // Without this the sheet stays open on top of the page the user just navigated to. Closing
  // inside the click handler alone is not enough: a route can also change from a link inside
  // the page, from the browser's back button, or from a redirect.
  //
  // Adjusted during render rather than in an effect. React re-runs the component immediately
  // with the new state and never commits the stale frame, so the sheet is gone in the same
  // paint as the new route; an effect would flash it for one frame and trips the
  // react-hooks/set-state-in-effect rule this repo lints with.
  const [sheetPath, setSheetPath] = useState(pathname);
  if (pathname !== sheetPath) {
    setSheetPath(pathname);
    if (open) setOpen(false);
  }

  return (
    <>
      <button
        className="nav-burger"
        aria-label={t("navMenu")}
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <Menu size={18} />
      </button>

      {open && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 44 }} onClick={() => setOpen(false)} />
          <nav className="nav-sheet">
            {buildNavEntries(items).map(entry => {
              const renderItem = (item: NavItem) => (
                <button
                  key={item.href}
                  className="nav-sheet-item"
                  data-active={isNavActive(item, pathname)}
                  onClick={() => { setOpen(false); router.push(item.href); }}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
              if (entry.kind === "item") return renderItem(entry.item);
              return (
                <div key={entry.key}>
                  <div className="nav-sheet-heading">{NAV_GROUPS[entry.key].label}</div>
                  {entry.items.map(renderItem)}
                </div>
              );
            })}
          </nav>
        </>
      )}
    </>
  );
}

// ─── Top bar ──────────────────────────────────────────────────────────────────
function TopBar() {
  const router = useRouter();
  const { data: session } = useSession();
  const { blur, setBlur } = usePrivacy();
  const { dark, setDark } = useTheme();
  const { layout, setLayout } = useLayout();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const user = session?.user;

  return (
    <header className="topbar" style={{
      position: "sticky", top: 0, zIndex: 40,
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "0 24px",
      height: "48px",
      background: "var(--color-bg)",
      borderBottom: "1px solid var(--color-border)",
    }}>
      {/* Logo */}
      <button onClick={() => router.push("/")} style={{
        display: "flex", alignItems: "center", gap: "8px", cursor: "pointer",
        background: "none", border: "none",
      }}>
        {/*
          Circle container with Apple blue ring — works on both dark and light navbars.
          White fill inside ensures the bar-chart icon (SVG default black) is always visible,
          even when <img> can't inherit currentColor.
        */}
        <div style={{
          width: 32, height: 32, borderRadius: "50%",
          border: "1.5px solid var(--color-accent-blue)",
          background: "#ffffff",
          display: "flex", alignItems: "center", justifyContent: "center",
          flexShrink: 0,
        }}>
          { }
          <img src="/logo.svg" alt="GSC Gets" height={18} style={{ display: "block" }} />
        </div>
      </button>

      {/* Primary nav tabs — the bar on desktop, the burger below 900px. Both render;
          globals.css picks one. */}
      <Suspense fallback={<div style={{ flex: 1 }} />}>
        <NavLinks />
      </Suspense>
      <Suspense fallback={null}>
        <NavBurger />
      </Suspense>

      {/* Sync now — fixed size, sits beside the avatar */}
      {user && <div style={{ marginRight: "10px" }}><SyncNowButton /></div>}

      {/* Avatar */}
      {user && (
        <div style={{ position: "relative" }}>
          <button onClick={() => setOpen(o => !o)} style={{
            width: "32px", height: "32px", borderRadius: "50%",
            overflow: "hidden", border: "2px solid transparent",
            cursor: "pointer", background: "none", padding: 0,
            transition: "border-color 0.15s",
          }}
            onMouseOver={e => e.currentTarget.style.borderColor = "var(--color-accent-purple)"}
            onMouseOut={e => { if (!open) e.currentTarget.style.borderColor = "transparent"; }}
          >
            {user.image ? (
               
              <img src={user.image} alt="avatar" width={32} height={32} style={{ display: "block" }} />
            ) : (
              <div style={{
                width: "100%", height: "100%",
                background: "var(--color-accent-purple)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "13px", fontWeight: 700, color: "var(--color-text-primary)",
              }}>
                {user.name?.[0]?.toUpperCase() ?? "?"}
              </div>
            )}
          </button>

          {open && (
            <>
              <div style={{ position: "fixed", inset: 0, zIndex: 49 }} onClick={() => setOpen(false)} />
              <div style={{
                position: "absolute", top: "calc(100% + 8px)", right: 0,
                width: "240px",
                background: "var(--color-card)", border: "1px solid var(--color-border)",
                borderRadius: "12px", overflow: "hidden",
                boxShadow: "0 8px 32px rgba(0,0,0,0.6)",
                zIndex: 50,
              }}>
                {/* User info */}
                <div style={{ padding: "14px 16px 12px", borderBottom: "1px solid var(--color-border)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    {user.image ? (
                       
                      <img src={user.image} alt="avatar" width={36} height={36} style={{ borderRadius: "50%" }} />
                    ) : (
                      <div style={{ width: "36px", height: "36px", borderRadius: "50%", background: "var(--color-accent-purple)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "14px", fontWeight: 700, color: "#fff" }}>
                        {user.name?.[0]?.toUpperCase() ?? "?"}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--color-text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {user.name ?? "Account"}
                      </div>
                      <div style={{ fontSize: "12px", color: "var(--color-text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {user.email}
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ padding: "6px 0" }}>
                  <MenuItem icon="⚙️" label={t("navSettings")} onClick={() => { setOpen(false); router.push("/settings"); }} />
                </div>

                <div style={{ height: "1px", background: "var(--color-border)" }} />

                <div style={{ padding: "6px 0" }}>
                  {/* Privacy Blur — controlled via global context */}
                  <button
                    onClick={() => setBlur(!blur)}
                    className={blur ? "menu-item menu-item-active" : "menu-item"}
                    style={{
                      display: "flex", alignItems: "center", gap: "10px",
                      padding: "9px 16px", fontSize: "13px",
                      color: blur ? "var(--color-accent-green)" : "var(--color-text-secondary)",
                      width: "100%",
                      background: blur ? "rgba(var(--color-accent-green-rgb, 29,131,72), 0.08)" : "transparent",
                      border: "none", cursor: "pointer",
                    }}
                  >
                    <span style={{ fontSize: "14px", width: "18px", textAlign: "center" }}>📷</span>
                    <span style={{ flex: 1, textAlign: "left" }}>{t("privacyBlur")}</span>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: blur ? "var(--color-accent-green)" : "var(--color-text-secondary)" }}>
                      {blur ? "ON" : "OFF"}
                    </span>
                  </button>
                  {/* Dark Mode — controlled via ThemeContext */}
                  <button
                    onClick={() => setDark(!dark)}
                    className={dark ? "menu-item menu-item-active" : "menu-item"}
                    style={{
                      display: "flex", alignItems: "center", gap: "10px",
                      padding: "9px 16px", fontSize: "13px",
                      color: dark ? "var(--color-accent-green)" : "var(--color-text-secondary)",
                      width: "100%",
                      background: dark ? "rgba(var(--color-accent-green-rgb, 29,131,72), 0.08)" : "transparent",
                      border: "none", cursor: "pointer",
                    }}
                  >
                    <span style={{ fontSize: "14px", width: "18px", textAlign: "center" }}>🌙</span>
                    <span style={{ flex: 1, textAlign: "left" }}>{t("darkMode")}</span>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: dark ? "var(--color-accent-green)" : "var(--color-text-secondary)" }}>
                      {dark ? "ON" : "OFF"}
                    </span>
                  </button>
                  {/* Layout — controlled via LayoutContext */}
                  <button
                    onClick={() => setLayout(layout === "wide" ? "default" : "wide")}
                    className={layout === "default" ? "menu-item menu-item-active" : "menu-item"}
                    style={{
                      display: "flex", alignItems: "center", gap: "10px",
                      padding: "9px 16px", fontSize: "13px",
                      color: layout === "default" ? "var(--color-accent-green)" : "var(--color-text-secondary)",
                      width: "100%",
                      background: layout === "default" ? "rgba(var(--color-accent-green-rgb, 29,131,72), 0.08)" : "transparent",
                      border: "none", cursor: "pointer",
                    }}
                  >
                    <span style={{ fontSize: "14px", width: "18px", textAlign: "center" }}>⇥</span>
                    <span style={{ flex: 1, textAlign: "left" }}>{t("layout")}</span>
                    <span style={{ fontSize: "11px", fontWeight: 700, color: layout === "default" ? "var(--color-accent-green)" : "var(--color-text-secondary)" }}>
                      {layout === "wide" ? t("layoutWide") : t("layoutDefault")}
                    </span>
                  </button>
                </div>

                <div style={{ height: "1px", background: "var(--color-border)" }} />

                <div style={{ padding: "6px 0" }}>
                </div>

                <div style={{ height: "1px", background: "var(--color-border)" }} />

                <div style={{ padding: "6px 0" }}>
                  <button onClick={() => signOut({ callbackUrl: "/login" })} style={{
                    display: "flex", alignItems: "center", gap: "10px",
                    padding: "9px 16px", fontSize: "13px", color: "#f87171",
                    width: "100%", background: "transparent", border: "none", cursor: "pointer",
                    transition: "background 0.15s",
                  }}
                    onMouseOver={e => e.currentTarget.style.background = "rgba(239,68,68,0.08)"}
                    onMouseOut={e => e.currentTarget.style.background = "transparent"}
                  >
                    <LogOut size={14} />
                    {t("signOut")}
                  </button>
                </div>

                <div style={{ height: "1px", background: "var(--color-border)" }} />
                <VersionInfo />
              </div>
            </>
          )}
        </div>
      )}

    </header>
  );
}

// ─── Shell ────────────────────────────────────────────────────────────────────
// Paths rendered without the app shell (no TopBar): auth pages, public share links, and the
// wave-nov public surfaces — the embeddable audit widget (N9) opens inside somebody else's
// iframe, and the client report link (N8, /share/report/<token>) opens for a customer. Both
// must render with zero app chrome. /share/report/ is already covered by the "/share" prefix;
// "/embed" is new.
const AUTH_PATHS = ["/login", "/share", "/join", "/privacy", "/privacy-policy"];

function Shell({ children }: { children: React.ReactNode }) {
  // Shell no longer reads the layout context: page width is applied through CSS custom properties
  // set on :root by LayoutProvider, not by re-rendering here. TopBar still subscribes to show the
  // toggle's current state in the menu.
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <TopBar />
      <PasswordChangeGate />
      <SchemaBanner />
      <main style={{
        flex: 1,
        overflow: "auto",
      }}>
        {/*
          No maxWidth/margin/padding here anymore. The Layout toggle now drives page width via CSS
          custom properties (--page-max-width / --page-padding) on :root, read by .main-content and
          the seo-tools/indexer layout wrappers. Centering pages here would have double-constrained
          those containers; letting them own their geometry means one toggle reaches every page.
        */}
        {children}
      </main>
    </div>
  );
}

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = AUTH_PATHS.some(p => pathname === p || pathname.startsWith(p + "/"));

  if (isAuthPage) return <>{children}</>;

  return <Shell>{children}</Shell>;
}
