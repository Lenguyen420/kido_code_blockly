FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts/copy-blockly-media.mjs scripts/
RUN npm ci --no-audit --no-fund

FROM dependencies AS build
COPY . .
ARG NEXT_PUBLIC_KIDO_API_URL
ARG NEXT_PUBLIC_KIDO_FIRMWARE_API_URL
ARG NEXT_PUBLIC_KIDO_GUEST_MODE
ARG ICHI_IOT_BACKEND_URL
ARG ICHI_IOT_DEVICE_MQTT_ENDPOINT
ARG ICHI_IOT_REALTIME_PATH
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
