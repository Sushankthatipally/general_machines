# syntax=docker/dockerfile:1

# Build stage: install with the locked versions and build the Next.js standalone server.
FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g pnpm@12.21.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN --mount=type=cache,id=pnpm-store,target=/root/.cache/pnpm-store \
    pnpm config set store-dir /root/.cache/pnpm-store && \
    pnpm install --frozen-lockfile
COPY . .
# Public build-time settings (inlined into the browser bundle; never put server secrets here).
ARG NEXT_PUBLIC_CHAT=1
ARG NEXT_PUBLIC_GOOGLE_MAPS_KEY=
# Build id (the commit): versions the service worker caches and lets Next.js reload a page
# from an older deploy instead of mixing old and new files.
ARG NEXT_DEPLOYMENT_ID=
ENV NEXT_PUBLIC_CHAT=$NEXT_PUBLIC_CHAT \
    NEXT_PUBLIC_GOOGLE_MAPS_KEY=$NEXT_PUBLIC_GOOGLE_MAPS_KEY \
    NEXT_DEPLOYMENT_ID=$NEXT_DEPLOYMENT_ID
RUN pnpm build

# Run stage: only the standalone server, static assets and public files.
FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NODE_OPTIONS=--max-old-space-size=160
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
