# syntax=docker/dockerfile:1

# Node 20 LTS (CI uses 20.14.0; this tag tracks the maintained 20.x Alpine line and
# ships manifests for linux/amd64 and linux/arm64). Override with --build-arg NODE_IMAGE=...
ARG NODE_IMAGE=node:20-alpine

# ---- build: install locked dependencies and produce a standalone Next.js server ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
# NEXT_PUBLIC_* values are inlined at build time, so the API URL must be known here.
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
# The npm ci cache is keyed only on these two files. This stage installs into
# its own layer, so a stale cached node_modules from an older multi-stage
# Dockerfile can no longer hide the `next` binary from `npm run build`.
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- runtime: only the standalone output and static assets ----
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static

# Next writes runtime caches under .next; the unprivileged user needs to own it.
RUN chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
