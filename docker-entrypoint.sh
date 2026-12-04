#!/bin/sh
# Container start. Runs as root only long enough to prepare the data volume, then hands the
# app to the unprivileged `node` user. Everything has a default, so on Railway the only
# variables you must set are OWNER_EMAIL and OWNER_PASSWORD.
set -eu

log() { echo "[gscgets] $*"; }
die() { echo "[gscgets] ERROR: $*" >&2; exit 1; }
# Started as root (normal): prepare the volume, then run as `node`. Started as any other user:
# just run as that user.
if [ "$(id -u)" = 0 ]; then as_app() { gosu node "$@"; }; else as_app() { "$@"; }; fi

ON_RAILWAY=""
[ -n "${RAILWAY_ENVIRONMENT_NAME:-}${RAILWAY_ENVIRONMENT:-}" ] && ON_RAILWAY=1

# ── Where data lives ─────────────────────────────────────────────────────────────────────────
# Railway tells us its volume path; elsewhere /data (the compose volume).
if [ -n "$ON_RAILWAY" ] && [ -z "${RAILWAY_VOLUME_MOUNT_PATH:-}" ] && [ -z "${DATABASE_URL:-}" ]; then
  die "No volume attached. In Railway: service → Settings → Volumes → add one mounted at /data, then redeploy. Without it every redeploy wipes your data."
fi
DATA_DIR="${DATA_DIR:-${RAILWAY_VOLUME_MOUNT_PATH:-/data}}"
mkdir -p "$DATA_DIR"
export DATABASE_URL="${DATABASE_URL:-file:$DATA_DIR/prod.db}"
# The app keeps PDFs and other files under ./data; point that at the volume too.
if [ ! -e ./data ] || [ -L ./data ]; then ln -sfn "$DATA_DIR" ./data; fi

# ── Session secret: generated once, kept on the volume ──────────────────────────────────────
if [ -z "${NEXTAUTH_SECRET:-}" ]; then
  SECRET_FILE="$DATA_DIR/.nextauth_secret"
  if [ ! -s "$SECRET_FILE" ]; then
    head -c 32 /dev/urandom | base64 > "$SECRET_FILE"
    chmod 600 "$SECRET_FILE"
    log "Generated a session secret (stored on the volume)."
  fi
  NEXTAUTH_SECRET="$(cat "$SECRET_FILE")"
  export NEXTAUTH_SECRET
fi
# A short or placeholder secret would let anyone who guesses it forge a login session.
if [ "${#NEXTAUTH_SECRET}" -lt 32 ]; then
  die "NEXTAUTH_SECRET is shorter than 32 characters. Leave it empty to have one generated, or use: openssl rand -base64 32"
fi

# ── Public URL ───────────────────────────────────────────────────────────────────────────────
if [ -z "${NEXTAUTH_URL:-}" ]; then
  if [ -n "${RAILWAY_PUBLIC_DOMAIN:-}" ]; then
    export NEXTAUTH_URL="https://$RAILWAY_PUBLIC_DOMAIN"
  elif [ -n "$ON_RAILWAY" ]; then
    die "No public domain yet. In Railway: service → Settings → Networking → Generate Domain, then redeploy."
  else
    die "Set NEXTAUTH_URL to the address you open the app at (e.g. http://192.168.1.20:3000)."
  fi
fi

# ── Network ──────────────────────────────────────────────────────────────────────────────────
export BIND_ADDR="${BIND_ADDR:-0.0.0.0}"   # inside the container; the host or edge decides exposure
export PORT="${PORT:-3000}"
# Railway's edge overwrites X-Real-IP with the real client address, so it is safe to trust there.
if [ -n "$ON_RAILWAY" ]; then export GSCGETS_CLIENT_IP_HEADER="${GSCGETS_CLIENT_IP_HEADER:-x-real-ip}"; fi
# Only the configured owner may ever claim this instance through Google sign-in.
if [ -n "${OWNER_EMAIL:-}" ]; then export GSCGETS_OWNER_EMAIL="${GSCGETS_OWNER_EMAIL:-$OWNER_EMAIL}"; fi

# A public instance without a pre-made owner could be claimed by whoever signs in first.
if [ -n "$ON_RAILWAY" ] && { [ -z "${OWNER_EMAIL:-}" ] || [ -z "${OWNER_PASSWORD:-}" ]; }; then
  die "Set OWNER_EMAIL and OWNER_PASSWORD (12+ characters) in the service variables, then redeploy."
fi

# ── Hand the volume to the app user (Railway mounts volumes owned by root) ───────────────────
if [ "$(id -u)" = 0 ]; then chown -R node:node "$DATA_DIR"; fi

log "Applying database schema..."
as_app npx prisma db push
as_app node scripts/backfill-last-successful-check.mjs

# ── Owner account: created on first boot only; later changes happen in Settings ─────────────
if [ -n "${OWNER_EMAIL:-}" ] && [ -n "${OWNER_PASSWORD:-}" ]; then
  # The password goes in through the environment, not argv, so it is not visible in `ps`.
  # On failure the script has already printed the reason (bad email, short password...).
  GSCGETS_INITIAL_PASSWORD="$OWNER_PASSWORD" as_app node scripts/create-owner.mjs --email "$OWNER_EMAIL" --if-missing \
    || die "Could not create the owner account; see the message above."
fi

log "Ready: $NEXTAUTH_URL"
log "Google OAuth redirect URI: $NEXTAUTH_URL/api/auth/callback/google"
# Start Next directly (not through npm, which turns a normal stop into "npm error signal
# SIGTERM" and a failed exit). When the platform stops the container, e.g. Railway retiring the
# old version after a deploy, pass the signal on, let Next finish, and exit 0, so a planned stop
# is never reported as a crash. A real crash still exits with the app's own code.
NEXT_BIN=./node_modules/.bin/next
set +e   # with -e the shell would quit on the interrupted wait before the trap could run
if [ "$(id -u)" = 0 ]; then gosu node "$NEXT_BIN" start -H "$BIND_ADDR" -p "$PORT" &
else "$NEXT_BIN" start -H "$BIND_ADDR" -p "$PORT" &
fi
child=$!
trap 'kill -TERM "$child" 2>/dev/null; wait "$child" 2>/dev/null; log "Stopped."; exit 0' TERM INT
wait "$child"
exit $?
