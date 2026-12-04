#!/usr/bin/env bash
# One-command Railway deploy for GSC Gets.
#
#   npm run railway                 # first deploy: creates project, volume, domain, owner login
#   npm run railway                 # later runs: just uploads and redeploys the current code
#
# Needs the Railway CLI (https://docs.railway.com/cli) and a Railway account.
set -euo pipefail
cd "$(dirname "$0")/.."

SERVICE="${RAILWAY_SERVICE_NAME:-gsc-gets}"   # same name as .railway/railway.ts and the template
say()  { printf '\n\033[1m%s\033[0m\n' "$*"; }
fail() { printf '\n\033[31m%s\033[0m\n' "$*" >&2; exit 1; }

command -v railway >/dev/null || fail "Install the Railway CLI first:  npm i -g @railway/cli"
railway whoami >/dev/null 2>&1 || railway login

# ── Already set up? Then this is just a redeploy. ─────────────────────────────────────────
# Read the variables into a string first: piping straight into `grep -q` can end the CLI with
# EPIPE, which under pipefail would send a redeploy down the first-time path.
has_owner() { [[ $'\n'"$1" == *$'\nOWNER_EMAIL='* ]]; }
EXISTING_VARS=""
if railway status >/dev/null 2>&1; then
  EXISTING_VARS="$(railway variable list -s "$SERVICE" --kv 2>/dev/null || true)"
  # Projects made by an older version of this script named the service "gscgets". Use it rather
  # than building a second, empty instance next to it.
  if ! has_owner "$EXISTING_VARS" && [[ -z "${RAILWAY_SERVICE_NAME:-}" ]]; then
    OLD_VARS="$(railway variable list -s gscgets --kv 2>/dev/null || true)"
    if has_owner "$OLD_VARS"; then SERVICE=gscgets; EXISTING_VARS="$OLD_VARS"; fi
  fi
  SERVICES="$(railway service list 2>/dev/null || true)"
  if ! has_owner "$EXISTING_VARS" && [[ "${SERVICES,,}" == *gsc* ]]; then
    fail "This folder is linked to a Railway project that already has a GSC Gets service, but it has no OWNER_EMAIL.
Set RAILWAY_SERVICE_NAME to that service's name and run again, or unlink with: railway unlink"
  fi
fi
if has_owner "$EXISTING_VARS"; then
  say "Deploying the current code to Railway..."
  railway up -s "$SERVICE" --detach
  say "Uploaded. Watch it with:  railway logs -s $SERVICE"
  exit 0
fi

# ── First-time setup ──────────────────────────────────────────────────────────────────────
read -rp "Your email (this is your login): " OWNER_EMAIL
[[ "$OWNER_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || fail "That doesn't look like an email."
# Not `tr </dev/urandom | head`: under pipefail, head closing the pipe kills tr with SIGPIPE
# and the script would exit silently right here.
OWNER_PASSWORD="$(openssl rand -base64 48 | LC_ALL=C tr -dc 'a-km-zA-HJ-NP-Z2-9' | cut -c1-20)"
[[ ${#OWNER_PASSWORD} -eq 20 ]] || fail "Could not generate a password (is openssl installed?)."

if ! railway status >/dev/null 2>&1; then
  say "Creating the Railway project..."
  railway init -n "${RAILWAY_PROJECT_NAME:-gsc-gets}"
fi

say "Creating the service, volume and domain..."
railway add -s "$SERVICE" >/dev/null
railway service link "$SERVICE" >/dev/null
railway volume add -m /data >/dev/null
DOMAIN_JSON="$(railway domain -s "$SERVICE" --json)"
DOMAIN="$(printf '%s' "$DOMAIN_JSON" | grep -oE '[a-z0-9.-]+\.up\.railway\.app' | sed -n 1p || true)"

say "Setting your login..."
railway variable set -s "$SERVICE" --skip-deploys \
  "OWNER_EMAIL=$OWNER_EMAIL" "OWNER_PASSWORD=$OWNER_PASSWORD" >/dev/null

say "Building and deploying (first build takes a few minutes)..."
railway up -s "$SERVICE" --detach

URL="https://${DOMAIN:-<your-app>.up.railway.app}"
cat <<MSG

────────────────────────────────────────────────────────────────────────────
 GSC Gets is deploying.

   Open:      $URL   (give the first build ~5 minutes)
   Email:     $OWNER_EMAIL
   Password:  $OWNER_PASSWORD
              Save it now. It is also in Railway → service → Variables.

 To pull in Search Console data, connect Google (one time, ~3 minutes):
   1. https://console.cloud.google.com/apis/credentials → Create credentials
      → OAuth client ID → Web application
   2. Authorized redirect URI:  $URL/api/auth/callback/google
   3. Enable "Google Search Console API" (and "Google Analytics Data API" if you want GA4)
   4. Run:  railway variable set -s $SERVICE GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=...
   5. In the app: Settings → My Google Accounts → Connect

 Later deploys:  npm run railway        Logs:  railway logs -s $SERVICE
────────────────────────────────────────────────────────────────────────────
MSG
