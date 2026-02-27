#!/bin/sh

echo "========================================"
echo "      Docker Disk Space Cleanup"
echo "========================================"

# Calculate usage before
echo "Usage BEFORE cleanup:"
docker system df

echo "----------------------------------------"
echo "Pruning dangling images (untagged)..."
# -f forces cleanup without confirmation
docker image prune -f

echo "----------------------------------------"
echo "Pruning unused build cache (older than 24h)..."
# Build cache grows very fast, but we want to keep recent cache for faster builds
docker builder prune --filter "until=24h" -f

echo "----------------------------------------"
echo "Cleaned up."
echo "Usage AFTER cleanup:"
docker system df

echo "========================================"
