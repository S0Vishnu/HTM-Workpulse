FROM node:20-alpine AS runtime

WORKDIR /app

# Copy workspace manifests first for optimal layer caching
COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/
COPY desktop/package.json ./desktop/

# Install only server production dependencies (skips Electron & client dev deps)
RUN npm ci --workspace=server --omit=dev --ignore-scripts \
  && npm cache clean --force

# Copy server source
COPY server/src ./server/src

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/src/index.js"]
