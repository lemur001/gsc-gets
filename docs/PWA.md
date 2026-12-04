# PWA and web push

GSC Gets installs on a phone as an app and receives push notifications about events (alerts,
uptime and so on) without Telegram, through the **Web Push** channel. Offline, it shows the
latest dashboard data.

## What you need first: HTTPS

The service worker and the Push API work **only on `https://`** (and on `localhost`). On
`http://` the interface does not show the subscribe button and explains why instead
(Settings → Push notifications → "Push needs HTTPS").

On **iOS** (16.4+), web push is available only to a PWA installed on the Home Screen: Safari →
"Share" → "Add to Home Screen", then subscribe in Settings after opening from the icon. On
Android and in desktop Chrome/Edge, subscribing works directly from the site.

## Installation

- **Android / Chrome / Edge**: an "Install app" button appears on the dashboard or in Settings
  (the `beforeinstallprompt` event).
- **iPhone / iPad**: there is no button, because iOS does not fire `beforeinstallprompt`. Follow
  the "Share → Add to Home Screen" instructions in the push settings card.

Manifest: `public/manifest.webmanifest` (`display: standalone`, 192/512 icons plus maskable in
`public/icons/`). Service worker: `public/sw.js`.

## Enabling push

Settings → "Push notifications":

1. "Enable on this device": the browser asks for permission, subscribes the device (a row in
   the `PushSubscription` table) and starts delivering notifications.
2. Each device has its own event filter (empty = all): alerts, uptime, indexing, mentions,
   local pack, trends. This is a specific person's phone: the owner's subscriptions and those
   of all accepted workspace members receive notifications independently.
3. "Send test": checks delivery to all devices of the workspace.
4. "Disable on this device", or delete the device row in the list.

A notification opens the related screen: a site alert opens the site page, anything else opens
the dashboard.

## VAPID keys

The keys are generated on the first request and stored in `InstanceSetting` (`vapid_public`,
`vapid_private`). The private key never goes to the browser.

Environment override (for example, shared keys across several instances):

```
GSCGETS_VAPID_PUBLIC_KEY=<urlsafe base64>
GSCGETS_VAPID_PRIVATE_KEY=<urlsafe base64>
GSCGETS_VAPID_SUBJECT=mailto:you@example.com
```

Env wins over storage; a half-configured env (only one of the two keys) is ignored entirely.
To generate a pair separately: `npx web-push generate-vapid-keys`.

## Delivery behavior

- `web-push.sendNotification` with `TTL: 3600` (one hour).
- If the push service answers **404/410**, the subscription is deleted immediately (the device
  unsubscribed).
- On any other error the `failures` counter grows; after **5 in a row** the subscription is
  deleted (app uninstalled or browser data cleared).
- Success resets the counter and writes `lastOkAt`, shown in the UI as "last successful
  delivery".
- The notification `body` is flat text without markdown, ≤ 240 characters.

The "Push to devices" button in the notification channels card shows the number of devices and
links to the push settings card.

## Offline reading

`public/sw.js` caches:

- HTML: network-first; offline, the last loaded copy is served;
- `/_next/static/**`: stale-while-revalidate;
- from the API, **only** `GET /api/uptime/status` and `GET /api/gsc/sites` (the dashboard
  summary). When the network is unavailable and the cache is served, a banner appears at the
  bottom of the screen: "Offline — data from {time}". All other API requests are never cached.

## Manual checklist

1. `https://…/manifest.webmanifest` opens as JSON; `https://…/sw.js` serves the file.
2. DevTools → Application → Manifest: 192/512 and maskable icons, no warnings.
3. Settings → Push: on http:// there is an explanation and no buttons; on https:// there is
   "Enable".
4. After subscribing: "Send test" → a notification titled GSC Gets.
5. Clicking the notification opens the related screen.
6. DevTools → Network → Offline → reload the dashboard: the banner "data from …" appears.
7. Network → Online: the banner disappears.

## Routes

| Method and path | Permission | What it does |
|---|---|---|
| `GET /api/push/vapid` | read | public VAPID key |
| `GET /api/push/subscribe` | read | my devices |
| `POST /api/push/subscribe` | act | subscribe a device (upsert by endpoint) |
| `PATCH /api/push/subscribe` | act | the device's event filter |
| `DELETE /api/push/subscribe` | act | delete a subscription |
| `POST /api/push/test` | act | test delivery to all workspace devices |

An instance without `prisma db push` answers `{ notMigrated: true }`, and the UI shows a hint.
