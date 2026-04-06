FROM node:22-alpine AS builder

WORKDIR /app

# Install build dependencies for native modules (mediasoup)
RUN apk add --no-cache python3 py3-pip make g++ linux-headers

# Install dependencies (cache layer - only rebuilds when package files change)
COPY package*.json ./
RUN npm install --legacy-peer-deps

# Copy source code
COPY . .

# Vite build-time env variables (passed via docker-compose build args)
ARG VITE_WALLETCONNECT_PROJECT_ID
ARG VITE_SERVER_URL

# Build Frontend (Vite)
RUN npm run build

# Prune dev dependencies so we can copy clean node_modules to runner
RUN npm prune --production --legacy-peer-deps

# --- PRODUCTION RUNNER ---
FROM node:22-alpine AS runner

WORKDIR /app

# Install only runtime native libs (no compiler toolchain needed)
RUN apk add --no-cache python3

# Copy production node_modules from builder (avoids second npm install)
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package*.json ./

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

# Fix permissions for the node user
RUN chown -R node:node /app

# Switch to non-root user for security
USER node

# Expose HTTP
EXPOSE 3000
# Expose Mediasoup UDP range (Documentation only, network_mode: host recommended)
EXPOSE 4000-4999/udp

# Start command
CMD ["node", "server/index.js"]
