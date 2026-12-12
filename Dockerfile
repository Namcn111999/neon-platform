# syntax=docker/dockerfile:1.7
# One multi-stage Dockerfile for all apps. Build a target with: docker build --target api|worker|web|migrate .
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
# Baked into the web bundle: "production" hides the demo-account warning on the QR page.
ARG NEXT_PUBLIC_APP_ENV=staging
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ARG CSP_EXTRA_ORIGINS=
ENV NEXT_PUBLIC_APP_ENV=$NEXT_PUBLIC_APP_ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL CSP_EXTRA_ORIGINS=$CSP_EXTRA_ORIGINS
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm build

FROM base AS api
ENV NODE_ENV=production MEDIA_DIR=/repo/media STORAGE_DIR=/data/storage
COPY --from=build /repo /repo
# Local document storage when S3 is not configured; a named volume inherits this owner.
RUN mkdir -p /data/storage && chown node:node /data/storage
WORKDIR /repo/apps/api
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://localhost:4000/v1/health/live || exit 1
CMD ["node", "dist/main.js"]

FROM base AS worker
ENV NODE_ENV=production STORAGE_DIR=/data/storage
COPY --from=build /repo /repo
RUN mkdir -p /data/storage && chown node:node /data/storage
WORKDIR /repo/apps/worker
USER node
CMD ["node", "dist/main.js"]

# Runs migrations, then seeds the curriculum tree (and demo data when SEED=demo).
FROM base AS migrate
COPY --from=build /repo /repo
CMD ["sh", "-c", "node db/migrate.mjs && node apps/api/dist/scripts/seed.js ${SEED:-taxonomy}"]

FROM node:22-alpine AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "apps/web/server.js"]
