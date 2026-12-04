"use client";
// The workspace time zone, chosen in Settings → Preferences. It is stored with the sync schedule
// (the scheduler needs it server-side) and used here for every time the dashboard prints.
// Until one is saved the stored value is "UTC"; the browser's own zone is the better guess then.
import { useEffect, useState } from "react";

const browserZone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
};

let cached: string | null = null;
let pending: Promise<string> | null = null;
const listeners = new Set<(z: string) => void>();

function load(): Promise<string> {
  if (cached) return Promise.resolve(cached);
  pending ??= fetch("/api/settings/sync")
    .then(r => (r.ok ? r.json() : null))
    .then(d => {
      const z = d?.settings?.timeZone;
      const zone: string = z && z !== "UTC" ? z : browserZone();
      cached = zone;
      return zone;
    })
    .catch(() => { const zone = browserZone(); cached = zone; return zone; });
  return pending;
}

/** Call after saving a new zone so open components re-render with it. */
export function setCachedTimeZone(z: string) {
  cached = z;
  pending = Promise.resolve(z);
  listeners.forEach(fn => fn(z));
}

export function useTimeZone(): string {
  const [zone, setZone] = useState<string>(() => cached ?? browserZone());
  useEffect(() => {
    let live = true;
    load().then(z => { if (live) setZone(z); });
    const fn = (z: string) => setZone(z);
    listeners.add(fn);
    return () => { live = false; listeners.delete(fn); };
  }, []);
  return zone;
}

/** All IANA zones the browser knows, with the given one guaranteed to be in the list. */
export function allTimeZones(current: string): string[] {
  let zones: string[] = [];
  try { zones = (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone"); } catch {}
  if (!zones.includes("UTC")) zones = ["UTC", ...zones];
  if (current && !zones.includes(current)) zones = [current, ...zones];
  return zones;
}
