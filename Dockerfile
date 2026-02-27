FROM node:22-alpine AS builder

WORKDIR /app

# Install build dependencies for native modules (mediasoup)
RUN apk add --no-cache python3 py3-pip make g++ linux-headers

# Install dependencies (Frontend & Backend merged strategy or monorepo)
# Copy putting package files first for better caching
COPY package*.json ./
RUN npm install --legacy-peer-deps

# Copy source code
COPY . .

# Build Frontend (Vite)
RUN npm run build

# --- PRODUCTION RUNNER ---
FROM node:22-alpine AS runner

WORKDIR /app

# Install runtime dependencies for mediasoup
RUN apk add --no-cache python3 py3-pip make g++ linux-headers

COPY package*.json ./
RUN npm install --production --legacy-peer-deps

# Copy built frontend assets from builder
COPY --from=builder /app/dist ./dist

# Copy backend source code
COPY server ./server

# Environment Variables Defaults (Can be overridden by Compose)
ENV NODE_ENV=production
ENV PORT=3000
ENV MEDIASOUP_LISTEN_PORT=4000
ENV MEDIASOUP_MIN_PORT=4000
ENV MEDIASOUP_MAX_PORT=4999

# Fix permissions for the node user (Recursively own /app)
RUN chown -R node:node /app

# Switch to non-root user for security
USER node

# Expose HTTP
EXPOSE 3000
# Expose Mediasoup UDP range (Documentation only, network_mode: host recommended)
EXPOSE 4000-4999/udp

# Start command (Starts serving frontend static files + API via Express)
CMD ["node", "server/index.js"]