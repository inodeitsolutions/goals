# syntax=docker/dockerfile:1

FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /app

# ---- build ----
FROM base AS build
COPY package.json pnpm-lock.yaml .npmrc ./
# --ignore-scripts: the `prepare` script needs project files that are copied below.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
# The build imports server modules, whose config is read lazily; this value is never used to connect.
ENV DATABASE_URL=mysql://build:build@localhost:3306/build
# Needs internet: Paraglide loads its message plugins from jsDelivr while compiling.
RUN pnpm build && pnpm prune --prod

# ---- runtime ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    RUN_MIGRATIONS=true
WORKDIR /app
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY server.js ./server.js
COPY --from=build /app/drizzle ./drizzle
# Runs as an unprivileged user; compose may override it (TrueNAS apps use 568).
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
