"use client";

// Portfolio-wide Content Decay view (was /?tab=decay).

import { useState } from "react";
import { BarChart2 } from "lucide-react";
import ContentDecayMap from "@/components/ContentDecayMap";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { SiteSelect, useFocusSite } from "@/components/SiteSwitcher";
import { setUrlParam } from "@/lib/usePersistedState";

export default function DecayPage() {
  const { t } = useLanguage();
  const focus = useFocusSite();
  // ?period=week|month pins the decay bucket so the link can be shared at the window it was
  // read at; moving the bucket selector rewrites the param without a navigation.
  const [period] = useState<"month" | "week" | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    const raw = new URLSearchParams(window.location.search).get("period");
    return raw === "month" || raw === "week" ? raw : undefined;
  });
  return (
    <div className="main-content" style={{ gap: "8px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px", flexWrap: "wrap" }}>
        <BarChart2 size={22} style={{ color: "var(--color-accent-blue)" }} />
        <h1 style={{ fontSize: "22px", fontWeight: 700, color: "var(--color-text-primary)", letterSpacing: "-0.02em", margin: 0 }}>{t("menuDecay")}</h1>
        <div style={{ marginLeft: "auto" }}>
          <SiteSelect value={focus.domain} onChange={focus.setDomain} allLabel="All sites" />
        </div>
      </div>
      <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", marginBottom: "8px" }}>{t("decayPageSub")}</div>
      {/* One client at a time by default; "All sites" stays one click away. */}
      {focus.siteDbId === null
        ? <div style={{ fontSize: "13px", color: "var(--color-text-secondary)", padding: "20px 0" }}>Loading…</div>
        : <ContentDecayMap key={focus.siteDbId} domain={focus.domain ?? ""} siteDbId={focus.siteDbId} initialPeriod={period} onPeriodChange={p => setUrlParam("period", p)} />}
    </div>
  );
}
