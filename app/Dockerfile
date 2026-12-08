# brumbaugh.fyi: site + editor in one container.
# GitHub builds this automatically (see .github/workflows/personal-site-image.yml)
# and publishes ghcr.io/stephan-brumbaugh/personal-site:latest for TrueNAS to pull.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server.js seed.json ./
COPY public ./public
COPY admin ./admin
ARG APP_VERSION=dev
ENV PORT=8080 DATA_DIR=/data APP_VERSION=$APP_VERSION
RUN mkdir -p /data && chown node:node /data
VOLUME ["/data"]
EXPOSE 8080
USER node
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8080/api/session').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
