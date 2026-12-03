# syntax=docker/dockerfile:1.7

# Multi-stage build: dependencies and the build toolchain stay out of the final image, which only holds the compiled
# app. Layers are ordered from least to most frequently changing so rebuilds reuse the npm install cache.
#
#   docker build -t little-star .
#   docker compose up --build        (app + PostgreSQL, see docker-compose.yml)

# A pinned version, not "latest": the same Dockerfile must build the same image next month.
ARG NODE_VERSION=22.21.0

# ---------- 1. Dependencies ----------
FROM node:${NODE_VERSION}-alpine AS deps
WORKDIR /app
# Only the files npm and Prisma need, so editing source code does not invalidate this layer.
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# `prisma generate` (run by postinstall) reads DATABASE_URL from the config but does not connect to it.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN npm ci

# ---------- 2. Build ----------
FROM node:${NODE_VERSION}-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 \
    BUILD_STANDALONE=true \
    DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    NEXTAUTH_SECRET="build-time-only-not-a-secret" \
    NEXTAUTH_URL="http://localhost:3000"
RUN npm run build

# ---------- 3. Database migrations ----------
# A separate, short-lived target: `docker compose` runs it once before the app starts. It needs the Prisma CLI, which
# the slim runtime image does not carry.
FROM deps AS migrate
COPY prisma ./prisma
COPY prisma.config.ts ./
CMD ["npx", "prisma", "migrate", "deploy"]

# ---------- 4. Runtime ----------
FROM node:${NODE_VERSION}-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Never run the server as root: a flaw in the app should not hand over the container.
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# The standalone output already contains the minimal node_modules the server needs.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

# Reports unhealthy (and lets an orchestrator restart the container) when the app or its database stops answering.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
