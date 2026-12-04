// Next.js instrumentation: runs once when the server process starts and starts the
// in-app background schedulers. Each one is a no-op until its feature is configured.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;

  // Search Console sync, rank checks, alerts.
  (await import('@/lib/syncScheduler')).startSyncScheduler();
  (await import('@/lib/rankScheduler')).startRankScheduler();
  (await import('@/lib/alertScheduler')).startAlertScheduler();
  (await import('@/lib/clarityScheduler')).startClarityScheduler();

  // Rank & SERP tracking.
  (await import('@/lib/serpmon/scheduler')).startSerpmonScheduler();
  (await import('@/lib/localGrid/presetScheduler')).startGridPresetScheduler();
  (await import('@/lib/local/scheduler')).startLocalScheduler();

  // Site health.
  (await import('@/lib/audit/auditScheduler')).startAuditScheduler();
  (await import('@/lib/uptime/scheduler')).startUptimeScheduler();
  (await import('@/lib/indexing/scheduler')).startIndexScheduler();
  (await import('@/lib/indexing/checkQueueScheduler')).startCheckQueueScheduler();
  (await import('@/lib/backlinks/scheduler')).startBacklinkToxScheduler();
  (await import('@/lib/seo/drSiteScheduler')).startDrSiteScheduler();
  // Paid: does nothing until switched on in Settings with a budget.
  (await import('@/lib/warmupScheduler')).startWarmupScheduler();
  (await import('@/lib/seo/dataforseoBacklinkScheduler')).startDataforseoBacklinkScheduler();

  // Client reports and backups.
  (await import('@/lib/reports/scheduler')).startReportsScheduler();
  (await import('@/lib/backup/scheduler')).startBackupScheduler();
}
