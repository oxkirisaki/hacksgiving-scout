# Zero-dependency Node service: no npm install step at all.
# LOCAL DEV ONLY. The Sprite does NOT use Docker — deploy via
# sprite-env services (see deploy/README.md).
FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
# No secrets baked in. Configure via Sprite secrets / env at runtime.
ENV NODE_ENV=production PORT=8080 SCAN_INTERVAL_MINUTES=360
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "src/index.js"]
