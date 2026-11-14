FROM node:22-bookworm-slim

# Set working directory
WORKDIR /app

# Install curl for container health check
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/*

# Copy package manifests for efficient layer caching
COPY package.json package-lock.json* ./

# Install project dependencies
RUN npm ci

# Copy application source and frontend files
COPY src/ ./src/
COPY frontend/ ./frontend/
COPY public/ ./public/
COPY vite.config.js ./
COPY .env.example ./

# Build production frontend bundle
RUN npm run build:ui

# Ensure data directory exists for volume mounting
RUN mkdir -p /app/data

# Production environment defaults
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

# Expose web console & API port
EXPOSE 3000

# Container healthcheck
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://127.0.0.1:3000/health || exit 1

# Start Valtry WhatsApp AI server
CMD ["npm", "start"]
