FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/scripts/account.js ./scripts/account.js
COPY --from=build --chown=node:node /app/lib/access-store.js /app/lib/fixtures.js ./lib/
COPY --from=build --chown=node:node /app/package.json ./package.json
RUN mkdir -p /app/state && chown node:node /app/state && chmod 700 /app/state
USER node
EXPOSE 3000
CMD ["node", "server.js"]
