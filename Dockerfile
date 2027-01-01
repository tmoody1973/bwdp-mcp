# syntax=docker/dockerfile:1
# bwdp-mcp production image. Coolify builds this from the repository root.

FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
# corepack reads the pnpm version from package.json's packageManager field.
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./

# Compiles src/ and the panel files to dist/ with the full dependency set.
FROM base AS build
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json vite.config.ts ./
COPY src ./src
RUN pnpm build

# Runtime dependencies only.
FROM base AS deps
RUN pnpm install --frozen-lockfile --prod

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3001
# Optional: the commit this image was built from, shown by /healthz.
# Coolify sets SOURCE_COMMIT in the running container instead; the server reads either.
ARG GIT_COMMIT=""
ENV GIT_COMMIT=$GIT_COMMIT
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# The four generated files only. data/raw (the downloaded page) stays out.
COPY data/bwdp.json data/sources.json data/build.json data/checks.json ./data/
# `node` is the unprivileged user the base image ships with.
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
