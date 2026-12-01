# Build context: repository root (npm workspaces).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --ignore-scripts
COPY tsconfig.base.json ./
COPY shared shared
COPY server server
RUN npm run build -w shared && npm run build -w server

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --ignore-scripts -w server -w shared && npm cache clean --force
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
WORKDIR /app/server
# Uploaded files live here (mounted as a volume by docker compose).
RUN mkdir -p /app/server/uploads && chown node:node /app/server/uploads
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
