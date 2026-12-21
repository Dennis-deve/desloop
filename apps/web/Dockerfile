# Build from the repository root:
#   docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://api.example.com -t desloop-web .
FROM node:22-slim AS build
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/sync-client/package.json packages/sync-client/
RUN npm ci
COPY apps/web apps/web
COPY packages/sync-client packages/sync-client
RUN npm run build -w @desloop/web

FROM node:22-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build /app /app
USER node
WORKDIR /app/apps/web
EXPOSE 3000
ENV PORT=3000
CMD ["sh", "-c", "npx next start -p ${PORT}"]
