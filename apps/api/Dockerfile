# Build context is the repo root (see docker-compose).
FROM node:20-alpine AS build
RUN corepack enable
WORKDIR /repo
ENV CI=true
COPY . .
RUN pnpm install --no-frozen-lockfile
RUN pnpm --filter @easycasa/shared build
RUN pnpm --filter @easycasa/api build

FROM node:20-alpine AS run
RUN apk add --no-cache ffmpeg \
  && corepack enable
WORKDIR /repo
ARG GIT_SHA=unknown
ARG BUILD_TIME=unknown
ENV GIT_SHA=$GIT_SHA
ENV BUILD_TIME=$BUILD_TIME
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
EXPOSE 4000
CMD ["node", "dist/main.js"]
