# Connecting Google Analytics 4 (GA4)

The **GA4** tab on a site card shows real Google Analytics data (Sessions, Engagement Rate, Key
Events and Revenue) with a day-by-day chart and the change versus the previous period.

This is an **optional** feature. The dashboard and the Google Search Console integration work
without it. Setup is one-time and takes a couple of minutes.

> If the GA4 tab is empty, the app shows a step-by-step guide and buttons to enable the APIs.
> This page has the same steps in more detail, plus error explanations.

---

## In short

1. Enable two APIs in Google Cloud (once per project).
2. Reconnect the Google accounts to grant access to Analytics.
3. Make sure the account has access to the GA4 property in Google Analytics itself.
4. On the GA4 tab, choose the property and click **Link Property**.

---

## Step 1: Enable two Google APIs

GA4 uses APIs that Search Console does not:

- **Google Analytics Data API** provides the numbers themselves (sessions, revenue, and so on).
- **Google Analytics Admin API** provides the list of available GA4 properties for the dropdown.

Open **Google Cloud Console** in the **same project** that holds your OAuth Client ID (the one
in `GOOGLE_CLIENT_ID`) and enable both:

| API | Link |
|---|---|
| Google Analytics **Data** API | https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com |
| Google Analytics **Admin** API | https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com |

On each page click **Enable**. Make sure the right project is selected in the top right.

> **Important:** APIs are enabled per **project**, not per account. Once is enough, and it
> covers all connected Google accounts at once. After enabling, wait 1-2 minutes, because
> Google notes that settings need time to propagate.

---

## Step 2: Reconnect Google accounts

To read GA4, the app needs the OAuth scope `https://www.googleapis.com/auth/analytics.readonly`.
It has been added to the app, but **already connected** accounts have old tokens without this
access. They must be re-authorized.

1. Open **Settings → My Google Accounts**.
2. Sign in again with the account you need (re-authorization).
3. On Google's consent screen, the **Google Analytics** checkbox should be ticked.

Check: next to each account in settings you can see the **GSC ✓** and **GA4 ✓** statuses. A
green **GA4** check means access to Analytics has been granted.

> On a **fresh** install this step is not needed, because access is requested at the first
> sign-in. Reconnecting is required only when upgrading from an old version.

---

## Step 3: Give the account access to the GA4 property

A property appears in the list on the GA4 tab only if the connected Google account has access
to it **in Google Analytics itself**. Access in Cloud Console and access to the property are
different things.

If the property you need is not in the list:

1. Open [Google Analytics](https://analytics.google.com/).
2. **Admin** (the gear) → **Property Access Management**.
3. Add the email of the connected Google account with at least the **Viewer** role.

---

## Step 4: Link the property

1. Open the site card → the **GA4** tab.
2. Choose the property in the dropdown.
3. Click **Link Property**.

The link is saved **separately for each site**. You can unlink at any time with the
**Unlink GA4** link; data is not deleted, the connection is just broken.

---

## OAuth app mode (Testing / Production)

The `analytics.readonly` scope is **sensitive**:

- **Testing** works only for accounts on the **Test users** list on the OAuth Consent Screen.
  Refresh tokens in this mode live **7 days**: after a week accounts quietly drop off, syncs
  stop, and everything else looks normal. For a permanent instance, click **Publish app**.
- **Production (Published)** works for any account. Without verification Google shows an "app
  not verified" screen → "Go anyway", which is normal for self-hosted use.

Google's "Restricted" review is not required for `analytics.readonly`, because it is a
sensitive scope, not a restricted one.

---

## Troubleshooting

**`Google Analytics Admin API has not been used in project ... or it is disabled`**
The needed API is not enabled. Go back to Step 1 and enable the **Data API** and **Admin API**
in the right project. Wait 1-2 minutes.

**`Request had insufficient authentication scopes` / `insufficient authentication scopes`**
The account has not been granted access to Analytics. Reconnect it (Step 2); **GA4 ✓** should
appear.

**The property list is empty, but the APIs are enabled and GA4 ✓ is lit**
The account has no access to a GA4 property. Grant access in Google Analytics (Step 3).

**`PERMISSION_DENIED` when linking a specific property**
The same case: the account has no rights on this property. Check Property Access Management.

---

## Which metrics are shown

| Metric | GA4 API | How it is calculated |
|---|---|---|
| Sessions | `sessions` | sum over the period |
| Engagement | `engagementRate` | average over the period (in %) |
| Key events | `keyEvents` | sum over the period |
| Revenue | `totalRevenue` | sum over the period |

The `+N%` delta next to each metric compares with the previous period of the same length.
