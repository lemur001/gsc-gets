"use client";

// The domain in a site page's breadcrumb, as a switcher: click it, type a few letters, Enter.
// The list comes from /api/gsc/sites?local=1 (stored sites only, no Google call), loaded the
// first time it opens. Switching keeps the current query string, so the period carries over.

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, Search } from "lucide-react";

const bare = (url: string) =>
  url.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/\/$/, "");

export default function SiteSwitcher({ domain, textStyle }: { domain: string; textStyle?: CSSProperties }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const [sites, setSites] = useState<string[] | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    if (sites) return;
    fetch("/api/gsc/sites?local=1")
      .then(r => (r.ok ? r.json() : { sites: [] }))
      .then(d => setSites([...new Set<string>((d.sites ?? []).map((s: { url: string }) => bare(s.url)))]))
      .catch(() => setSites([]));
  }, [open, sites]);

  // Close on a click anywhere else.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (sites ?? []).filter(s => s !== domain && (!q || s.toLowerCase().includes(q)));
  }, [sites, query, domain]);

  const go = (target: string) => {
    setOpen(false);
    setQuery("");
    // /site/<domain>/<tab...> keeps the tab; the query string keeps the period.
    const rest = pathname.split("/").slice(3).join("/");
    const qs = search.toString();
    router.push(`/site/${encodeURIComponent(target)}${rest ? `/${rest}` : ""}${qs ? `?${qs}` : ""}`);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive(i => Math.min(i + 1, matches.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(i => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && matches[active]) go(matches[active]);
  };

  return (
    <div ref={box} style={{ position: "relative" }}>
      <button type="button" onClick={() => setOpen(o => !o)} title="Switch site"
        aria-haspopup="listbox" aria-expanded={open}
        style={{ display: "flex", alignItems: "center", gap: 4, border: "none", background: "none", padding: "4px 6px",
          margin: "0 -6px", borderRadius: 6, cursor: "pointer", color: "var(--color-text-primary)" }}
        onMouseEnter={e => (e.currentTarget.style.background = "var(--color-bg)")}
        onMouseLeave={e => (e.currentTarget.style.background = "none")}>
        <span style={{ fontSize: 14, fontWeight: 600, ...textStyle }}>{domain}</span>
        <ChevronDown size={14} style={{ color: "var(--color-text-secondary)" }} />
      </button>

      {open && (
        <div role="dialog" aria-label="Switch site"
          style={{ position: "absolute", top: "calc(100% + 6px)", left: -6, zIndex: 50, width: 320, maxWidth: "90vw",
            background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: 10,
            boxShadow: "0 8px 24px rgba(0,0,0,0.12)", overflow: "hidden" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderBottom: "1px solid var(--color-border)" }}>
            <Search size={14} style={{ color: "var(--color-text-secondary)", flexShrink: 0 }} />
            <input ref={input} value={query} placeholder="Search sites…" aria-label="Search sites"
              onChange={e => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKey}
              style={{ flex: 1, minWidth: 0, border: "none", outline: "none", background: "none", fontSize: 13,
                color: "var(--color-text-primary)" }} />
          </div>
          <div role="listbox" style={{ maxHeight: 320, overflowY: "auto", padding: 4 }}>
            {sites === null && <div style={{ padding: "10px 12px", fontSize: 13, color: "var(--color-text-secondary)" }}>Loading…</div>}
            {sites !== null && matches.length === 0 && (
              <div style={{ padding: "10px 12px", fontSize: 13, color: "var(--color-text-secondary)" }}>No other sites match.</div>
            )}
            {matches.map((s, i) => (
              <button key={s} type="button" role="option" aria-selected={i === active}
                onClick={() => go(s)} onMouseEnter={() => setActive(i)}
                style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", border: "none",
                  borderRadius: 6, padding: "8px 10px", fontSize: 13, cursor: "pointer", color: "var(--color-text-primary)",
                  background: i === active ? "var(--color-bg)" : "none" }}>
                { }
                <img src={`/api/favicon?domain=${s}`} width={14} height={14} alt="" style={{ borderRadius: 2, flexShrink: 0 }}
                  onError={e => ((e.target as HTMLImageElement).style.visibility = "hidden")} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", ...textStyle }}>{s}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
