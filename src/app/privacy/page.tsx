import type { Metadata } from "next";

// Public privacy policy. Google requires one before an OAuth app that reads Search Console
// data can be published. Set PRIVACY_CONTACT (an email or URL) to show how to reach the operator.
export const metadata: Metadata = { title: "Privacy policy" };
export const dynamic = "force-dynamic";

const h2 = { fontSize: 18, margin: "28px 0 8px" } as const;

export default function PrivacyPage() {
  const contact = process.env.PRIVACY_CONTACT?.trim();
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "48px 20px", lineHeight: 1.6, fontSize: 15 }}>
      <h1 style={{ fontSize: 26, marginBottom: 4 }}>Privacy policy</h1>
      <p style={{ opacity: 0.7, marginTop: 0 }}>Last updated 2 December 2026</p>

      <p>
        This site runs a private, self-hosted copy of GSC Gets, a Search Console dashboard. It is
        used only by its operator and the people they invite. There is no public sign-up.
      </p>

      <h2 style={h2}>What we access from Google</h2>
      <p>When you click Connect and approve access, the app receives:</p>
      <ul>
        <li>your Google account email address, name and profile picture, to identify the connection;</li>
        <li>read-only Search Console data for the properties your account can see;</li>
        <li>read-only Google Analytics data, if you connect GA4;</li>
        <li>Google Business Profile data, only if you choose to connect a Business Profile.</li>
      </ul>

      <h2 style={h2}>How it is used</h2>
      <p>
        The data is used only to show you reports, rankings, alerts and charts for your own sites inside
        this app. It is not sold, not used for advertising, and not shared with anyone except where you
        send it yourself (for example a report you email or an integration you set up).
      </p>
      <p>
        The use and transfer of information received from Google APIs follows the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>

      <h2 style={h2}>Where it is stored</h2>
      <p>
        Data and access tokens are stored in this app&apos;s own database on its hosting server. Access
        requires a login.
      </p>

      <h2 style={h2}>Removing access and data</h2>
      <p>
        Disconnecting a Google account in Settings deletes its stored tokens. You can also revoke access
        at any time at{" "}
        <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>. To have
        your synced data deleted, ask the operator.
      </p>

      {contact && (
        <>
          <h2 style={h2}>Contact</h2>
          <p>{contact}</p>
        </>
      )}
    </main>
  );
}
