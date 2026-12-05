"use client";

// Searchable site dropdown, in two uses:
//  - SiteSwitcher: the domain in a site page's breadcrumb; picking one navigates to that site.
//  - SiteSelect:   the "which client" control on the portfolio pages (Potential, Decay,
//                  Cannibalization); "All sites" or one site, chosen in place.
// The list comes from /api/gsc/sites?local=1 (stored sites only, no Google call), fetched once per
// page load and shared by every dropdown on the page.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Globe, Search } from "lucide-react";

export interface SiteEntry { id: string; domain: string }

const bare = (url: string) =>
  url.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/\/$/, "");

let sitesPromise: Promise<SiteEntry[]> | null = null;
/** The workspace's sites (not archived, not hidden), A–Z by domain, one entry per domain. */
export function loadSites(): Promise<SiteEntry[]> {
  sitesPromise ??= fetch("/api/gsc/sites?local=1")
    .then(r => (r.ok ? r.json() : { sites: [] }))
    .then(d => {
      const seen = new Set<string>();
      const out: SiteEntry[] = [];
      for (const s of (d.sites ?? []) as { id: string; url: string }[]) {
        const domain = bare(s.url);
        if (seen.has(domain)) continue;
        seen.add(domain);
        out.push({ id: s.id, domain });
      }
      return out.sort((a, b) => a.domain.localeCompare(b.domain));
    })
    .catch(() => { sitesPromise = null; return []; });
  return sitesPromise;
}

export function useSites(): SiteEntry[] | null {
  const [sites, setSites] = useState<SiteEntry[] | null>(null);
  useEffect(() => { let live = true; loadSites().then(s => { if (live) setSites(s); }); return () => { live = false; }; }, []);
  return sites;
}

const ALL = "\u0000all";

/**
 * The dropdown itself. `value` is a domain, or null for "All sites" (offered only when
 * `allLabel` is given).
 */
export function SiteSelect({ value, onChange, allLabel, textStyle, compact }: {
  value: string | null;
  onChange: (domain: string | null) => void;
  allLabel?: string;
  textStyle?: CSSProperties;
  /** Breadcrumb look (plain text) rather than a bordered control. */
  compact?: boolean;
}) {
  const sites = useSites();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (sites ?? []).map(s => s.domain).filter(d => !q || d.toLowerCase().includes(q));
    return allLabel && !q ? [ALL, ...list] : list;
  }, [sites, query, allLabel]);

  const pick = (opt: string) => {
    setOpen(false);
    setQuery("");
    onChange(opt === ALL ? null : opt);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive(i => Math.min(i + 1, options.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && options[active] !== undefined) pick(options[active]);
  };

  const label = value ?? allLabel ?? "";
  const count = sites?.length;

  return (
    <div ref={box} style={{ position: "relative", display: "inline-block" }}>
      <button type="button" onClick={() => setOpen(o => !o)} title="Switch site"
        aria-haspopup="listbox" aria-expanded={open}
        style={compact
          ? { display: "flex", alignItems: "center", gap: 4, border: "none", background: "none", padding: "4px 6px",
              margin: "0 -6px", borderRadius: 6, cursor: "pointer", color: "var(--color-text-primary)" }
          : { display: "flex", alignItems: "center", gap: 8, border: "1px solid var(--color-border)", background: "var(--color-card)",
              padding: "7px 12px", borderRadius: 8, cursor: "pointer", color: "var(--color-text-primary)", maxWidth: "100%" }}>
        {!compact && (value
          ? <img src={`/api/favicon?domain=${value}`} width={14} height={14} alt="" style={{ borderRadius: 2 }} />
          : <Globe size={14} style={{ color: "var(--color-text-secondary)" }} />)}
        <span style={{ fontSize: compact ? 14 : 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", ...(value ? textStyle : {}) }}>
          {value ? label : `${label}${count != null ? ` (${count})` : ""}`}
        </span>
        <ChevronDown size={14} style={{ color: "var(--color-text-secondary)", flexShrink: 0 }} />
      </button>

      {open && (
        <div role="dialog" aria-label="Switch site"
          style={{ position: "absolute", top: "calc(100% + 6px)", left: compact ? -6 : 0, zIndex: 50, width: 320, maxWidth: "90vw",
            background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0,0,0,0.12)", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderBottom: "1px solid var(--color-border)" }}>
            <Search size={14} style={{ color: "var(--color-text-secondary)", flexShrink: 0 }} />
            <input ref={input} value={query} placeholder="Search sites…" aria-label="Search sites"
              onChange={e => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKey}
              style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "none", fontSize: 13,
                color: "var(--color-text-primary)" }} />
          </div>
          <div role="listbox" style={{ maxHeight: 340, overflowY: "auto", padding: 4 }}>
            {sites === null && <div style={{ padding: "10px 12px", fontSize: 13, color: "var(--color-text-secondary)" }}>Loading…</div>}
            {sites !== null && options.length === 0 && (
              <div style={{ padding: "10px 12px", fontSize: 13, color: "var(--color-text-secondary)" }}>No sites match.</div>
            )}
            {options.map((opt, i) => {
              const isAll = opt === ALL;
              const selected = isAll ? value === null : opt === value;
              return (
                <button key={opt} type="button" role="option" aria-selected={selected}
                  onClick={() => pick(opt)} onMouseEnter={() => setActive(i)}
                  style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", border: "none",
                    borderRadius: 6, padding: "8px 10px", fontSize: 13, cursor: "pointer", color: "var(--color-text-primary)",
                    fontWeight: selected ? 700 : 400,
                    background: i === active ? "var(--color-bg)" : "none",
                    borderBottom: isAll ? "1px solid var(--color-border)" : "none" }}>
                  {isAll
                    ? <Globe size={14} style={{ color: "var(--color-text-secondary)", flexShrink: 0 }} />
                    : <img src={`/api/favicon?domain=${opt}`} width={14} height={14} alt="" style={{ borderRadius: 2, flexShrink: 0 }}
                        onError={e => ((e.target as HTMLImageElement).style.visibility = "hidden")} />}
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", ...(isAll ? {} : textStyle) }}>
                    {isAll ? allLabel : opt}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** Breadcrumb domain on a site page: picking another site opens that site, same tab and period. */
export default function SiteSwitcher({ domain, textStyle }: { domain: string; textStyle?: CSSProperties }) {
  const router = useRouter();
  const search = useSearchParams();
  return (
    <SiteSelect compact value={domain} textStyle={textStyle} onChange={target => {
      if (!target || target === domain) return;
      const qs = search.toString();
      router.push(`/site/${encodeURIComponent(target)}${qs ? `?${qs}` : ""}`);
    }} />
  );
}

const FOCUS_KEY = "gsc_focus_site";

/**
 * The portfolio pages' chosen site: `?site=<domain>` in the URL, else the last choice (shared by
 * Potential, Decay and Cannibalization), else all sites. Returns the domain and its database id
 * ("all" when none is chosen, which is what the report components take).
 */
export function useFocusSite(): { domain: string | null; siteDbId: string | null; setDomain: (d: string | null) => void } {
  const sites = useSites();
  // Read after mount, not during render: the server has no URL query or storage, and a first
  // render that differed from it would be a hydration mismatch. `ready` holds the report back
  // until then, so it does not load all sites first and the chosen one a moment later.
  const [domain, setDomainState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("site");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of browser state
    setDomainState(fromUrl !== null ? fromUrl || null : window.localStorage.getItem(FOCUS_KEY) || null);
    setReady(true);
  }, []);

  const setDomain = (d: string | null) => {
    setDomainState(d);
    try {
      if (d) window.localStorage.setItem(FOCUS_KEY, d); else window.localStorage.removeItem(FOCUS_KEY);
      const url = new URL(window.location.href);
      if (d) url.searchParams.set("site", d); else url.searchParams.delete("site");
      window.history.replaceState(null, "", url.toString());
    } catch { /* storage or history unavailable: the choice still holds for this view */ }
  };

  // A remembered site that no longer exists (archived, hidden, removed) falls back to all sites.
  const entry = domain && sites ? sites.find(s => s.domain === domain) ?? null : null;
  const resolved = sites && domain && !entry ? null : domain;
  return { domain: resolved, siteDbId: sites === null || !ready ? null : entry ? entry.id : "all", setDomain };
}
