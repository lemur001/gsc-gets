# GSC Gets — Docker image (used by Railway and docker compose).
# Railway: `npm run railway` (see README). LAN: `docker compose up -d`.

FROM node:24-bookworm-slim AS build
WORKDIR /app

# Native build tools for better-sqlite3 (its prebuilds usually suffice on x64,
# but this keeps arm64/unusual platforms working too).
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ openssl && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# postinstall runs `prisma generate`, which needs DATABASE_URL to exist (value unused for generate)
ENV DATABASE_URL="file:/data/prod.db"
RUN npm ci

COPY . .
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
# DATABASE_URL is set by docker-entrypoint.sh from the mounted volume.

# gosu: the entrypoint prepares the volume as root, then runs the app as the `node` user.
RUN apt-get update && apt-get install -y --no-install-recommends openssl gosu && rm -rf /var/lib/apt/lists/*

COPY --from=build /app ./
COPY docker-entrypoint.sh /docker-entrypoint.sh
# The app writes only to .next (runtime cache) and the data volume.
RUN chmod +x /docker-entrypoint.sh && mkdir -p /data && chown -R node:node /app/.next /data

EXPOSE 3000

ENTRYPOINT ["/docker-entrypoint.sh"]
