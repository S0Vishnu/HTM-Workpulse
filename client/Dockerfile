# ---------- Build stage ----------
FROM node:20-alpine AS builder

WORKDIR /app

# Copy workspace manifests first for optimal layer caching
COPY package.json package-lock.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
COPY desktop/package.json ./desktop/

RUN npm ci --workspace=client --ignore-scripts

# Copy client source and build static bundle
COPY client ./client

ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build --workspace=client

# ---------- Production stage ----------
FROM nginx:1.27-alpine AS runtime

COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/client/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:80/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
