"use client";
// Top-bar "sync now": one fixed-size icon, so nothing beside it moves when its state changes.
// The sync runs on the server; the dashboard hears about a start through the
// "gsc-sync-started" window event and shows progress and warnings itself.
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { fetchSyncState, watchSync, type SyncState } from "@/lib/syncedAt";
import { useTimeZone } from "@/lib/useTimeZone";

export const SYNC_STARTED_EVENT = "gsc-sync-started";

export default function SyncNowButton() {
  const tz = useTimeZone();
  const [state, setState] = useState<SyncState | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef<(() => void) | null>(null);

  const follow = () => {
    stop.current?.();
    stop.current = watchSync(s => { setState(s); setBusy(false); }, () => setBusy(false));
  };

  useEffect(() => {
    fetchSyncState().then(s => {
      if (!s) return;
      setState(s);
      if (s.syncing) { setBusy(true); follow(); }
    });
    // A sync started elsewhere (Settings → Sync) is followed too.
    const onStart = () => { setBusy(true); follow(); };
    window.addEventListener(SYNC_STARTED_EVENT, onStart);
    return () => { window.removeEventListener(SYNC_STARTED_EVENT, onStart); stop.current?.(); };
  }, []);

  const start = async () => {
    if (busy) return;
    setBusy(true);
    const res = await fetch("/api/gsc/sync", { method: "POST" }).catch(() => null);
    if (!res?.ok) { setBusy(false); return; }
    window.dispatchEvent(new Event(SYNC_STARTED_EVENT));
  };

  const failed = !!state && (state.needsReauth || (state.accountErrors > 0 && state.sitesSynced === 0));
  const last = state?.lastSuccessAt;
  const title = busy ? "Syncing Search Console…"
    : `Sync now${last ? ` · last synced ${last.toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}${failed ? " · last sync had errors" : ""}`;

  return (
    <button onClick={start} disabled={busy} title={title} aria-label={title} style={{
      width: 32, height: 32, flexShrink: 0, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
      border: "1px solid var(--color-border)", background: "transparent", cursor: busy ? "default" : "pointer",
      color: failed && !busy ? "#EF4444" : busy ? "#3B82F6" : "var(--color-text-secondary)",
    }}>
      <RefreshCw size={15} style={{ animation: busy ? "gsc-spin 1.2s linear infinite" : "none" }} />
      <style>{`@keyframes gsc-spin { to { transform: rotate(360deg); } }`}</style>
    </button>
  );
}
