# syntax=docker/dockerfile:1.7
# One multi-stage Dockerfile for all apps. Build a target with: docker build --target api|worker|web .
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo

FROM base AS build
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
RUN pnpm build

FROM base AS api
ENV NODE_ENV=production
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://localhost:4000/v1/health/live || exit 1
CMD ["node", "dist/main.js"]

FROM base AS worker
ENV NODE_ENV=production
COPY --from=build /repo /repo
WORKDIR /repo/apps/worker
USER node
CMD ["node", "dist/main.js"]

FROM base AS migrate
COPY --from=build /repo /repo
CMD ["node", "db/migrate.mjs"]

FROM node:22-alpine AS web
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "apps/web/server.js"]
