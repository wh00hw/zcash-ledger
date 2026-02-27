import Redis from 'ioredis';

class RedisManager {



    constructor() {
        this.redis = new Redis({
            host: process.env.REDIS_HOST || 'localhost',
            port: process.env.REDIS_PORT || 6379,
            retryStrategy: (times) => {
                const delay = Math.min(times * 50, 2000);
                return delay;
            },
            maxRetriesPerRequest: 3
        });

        this.redis.on('connect', () => {
            console.log('✅ Redis connected');
        });

        this.redis.on('error', (err) => {
            console.error('❌ Redis error:', err);
        });

        // Session expiry time (1 hour)
        this.SESSION_TTL = 86400; // 24h
        this.ROOM_CACHE_TTL = 604800; // 7 days (Persistent Rooms)
    }

    // ========== USER SESSIONS ==========

    /**
     * Create or update user session
     * @param {string} socketId - Socket ID
     * @param {object} userData - User data (username, role, etc.)
     */
    async setUserSession(socketId, userData) {
        const key = `session:${socketId}`;
        await this.redis.setex(key, this.SESSION_TTL, JSON.stringify({
            ...userData,
            lastActive: Date.now()
        }));
    }

    /**
     * Get user session
     * @param {string} socketId - Socket ID
     * @returns {object|null} User data or null
     */
    async getUserSession(socketId) {
        const key = `session:${socketId}`;
        const data = await this.redis.get(key);
        return data ? JSON.parse(data) : null;
    }

    /**
     * Delete user session
     * @param {string} socketId - Socket ID
     */
    async deleteUserSession(socketId) {
        const key = `session:${socketId}`;
        await this.redis.del(key);
    }

    async touchSession(socketId) {
        const session = await this.getUserSession(socketId);
        if (session) {
            session.lastActive = Date.now();
            await this.setUserSession(socketId, session);
        }
    }

    // --- WALLET-CENTRIC AUTH SYSTEM (Simplified) ---

    /**
     * Ensure user profile exists for wallet login
     * @param {string} username 
     * @param {string} userId (Wallet Address)
     */
    async ensureUser(username, userId) {
        const normalized = username.toLowerCase().trim();
        const key = `u:${normalized}`;

        const exists = await this.redis.exists(key);

        if (!exists) {
            const pl = this.redis.pipeline();
            pl.hset(key, 'id', userId);
            pl.hset(key, 'created', Date.now());
            // No passwords anymore
            await pl.exec();
            await this.redis.sadd('usernames:list', normalized);
            return { success: true, isNew: true };
        }

        return { success: true, isNew: false };
    }

    /**
     * Release a username
     * @param {string} username 
     */
    async releaseUsername(username) {
        if (!username) return;
        const normalized = username.toLowerCase().trim();
        await this.redis.hdel('usernames:owner', normalized);
    }

    // ========== ROOM STATE MANAGEMENT ==========

    /**
     * Cache room state for fast retrieval
     * @param {string} roomId - Room ID
     * @param {object} roomData - Room data
     */
    async cacheRoomState(roomId, roomData) {
        const key = `room:${roomId}`;
        await this.redis.setex(key, this.ROOM_CACHE_TTL, JSON.stringify(roomData));
        await this.redis.sadd('rooms:directory', roomId); // Add to directory
    }

    /**
     * Get cached room state
     * @param {string} roomId - Room ID
     * @returns {object|null} Room data or null
     */
    async getRoomState(roomId) {
        const key = `room:${roomId}`;
        const data = await this.redis.get(key);
        return data ? JSON.parse(data) : null;
    }

    /**
     * Delete room cache and all associated data
     * @param {string} roomId - Room ID
     */
    async deleteRoomState(roomId) {
        const keys = [
            `room:${roomId}`,
            `room:${roomId}:users`,
            `room:${roomId}:speakers`,
            `room:${roomId}:authorizedSpeakers`,
            `room:${roomId}:inviteTokens`,
            `room:${roomId}:chat`,
            `room:${roomId}:tipTotal`,
            `room:${roomId}:tipHistory`,
            `room:${roomId}:tippers`,
            `room:${roomId}:organizerWallet`
        ];

        await this.redis.del(...keys);
        await this.redis.srem('rooms:directory', roomId);
    }

    /**
     * Persist room (remove TTLs) making it permanent
     * @param {string} roomId - Room ID
     */
    async persistRoom(roomId) {
        const keys = [
            `room:${roomId}`,
            `room:${roomId}:users`,
            `room:${roomId}:speakers`,
            `room:${roomId}:authorizedSpeakers`,
            `room:${roomId}:inviteTokens`,
            `room:${roomId}:chat`,
            `room:${roomId}:tipTotal`,
            `room:${roomId}:tipHistory`,
            `room:${roomId}:tippers`,
            `room:${roomId}:organizerWallet`
        ];

        const pipeline = this.redis.pipeline();
        keys.forEach(key => pipeline.persist(key));
        await pipeline.exec();
        console.log(`[REDIS] Room ${roomId} persisted (TTLs removed)`);
    }

    /**
     * Get all persistent room IDs
     * @returns {Promise<string[]>}
     */
    async getDirectoryRooms() {
        return await this.redis.smembers('rooms:directory');
    }

    /**
     * Add user to room's active users set
     * @param {string} roomId - Room ID
     * @param {string} socketId - Socket ID
     */
    async addUserToRoom(roomId, socketId) {
        const key = `room:${roomId}:users`;
        await this.redis.sadd(key, socketId);
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
    }

    /**
     * Remove user from room's active users set
     * @param {string} roomId - Room ID
     * @param {string} socketId - Socket ID
     */
    async removeUserFromRoom(roomId, socketId) {
        const key = `room:${roomId}:users`;
        await this.redis.srem(key, socketId);
    }

    /**
     * Get all users in a room
     * @param {string} roomId - Room ID
     * @returns {Array<string>} Array of socket IDs
     */
    async getRoomUsers(roomId) {
        const key = `room:${roomId}:users`;
        return await this.redis.smembers(key);
    }

    /**
     * Get room user count
     * @param {string} roomId - Room ID
     * @returns {number} User count
     */
    async getRoomUserCount(roomId) {
        const key = `room:${roomId}:users`;
        return await this.redis.scard(key);
    }

    // ========== SPEAKER MANAGEMENT ==========

    /**
     * Add speaker to room
     * @param {string} roomId - Room ID
     * @param {string} socketId - Socket ID
     * @param {number} pitch - Assigned pitch
     */
    async addSpeaker(roomId, socketId, pitch, username, userId) {
        const key = `room:${roomId}:speakers`;
        await this.redis.hset(key, socketId, JSON.stringify({ pitch, joinedAt: Date.now(), username, userId }));
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
    }

    /**
     * Remove speaker from room
     * @param {string} roomId - Room ID
     * @param {string} socketId - Socket ID
     */
    async removeSpeaker(roomId, socketId) {
        const key = `room:${roomId}:speakers`;
        await this.redis.hdel(key, socketId);
    }

    /**
     * Get all speakers in room
     * @param {string} roomId - Room ID
     * @returns {object} Map of socketId -> speaker data
     */
    async getSpeakers(roomId) {
        const key = `room:${roomId}:speakers`;
        const speakers = await this.redis.hgetall(key);
        const result = {};
        for (const [socketId, data] of Object.entries(speakers)) {
            result[socketId] = JSON.parse(data);
        }
        return result;
    }

    /**
     * Get speaker count in room
     * @param {string} roomId - Room ID
     * @returns {number} Speaker count
     */
    async getSpeakerCount(roomId) {
        const key = `room:${roomId}:speakers`;
        return await this.redis.hlen(key);
    }

    /**
     * Remove all speaker entries for a specific userId (handles stale socketIds)
     * @param {string} roomId - Room ID
     * @param {string} userId - User ID (wallet address)
     * @returns {number} Number of entries removed
     */
    async removeSpeakerByUserId(roomId, userId) {
        const key = `room:${roomId}:speakers`;
        const speakers = await this.redis.hgetall(key);
        let removed = 0;

        for (const [socketId, dataStr] of Object.entries(speakers)) {
            try {
                const data = JSON.parse(dataStr);
                if (data.userId === userId) {
                    await this.redis.hdel(key, socketId);
                    removed++;
                }
            } catch (e) {
                // Skip invalid JSON
            }
        }
        return removed;
    }

    /**
     * Check if userId is already a speaker (any socketId)
     * @param {string} roomId - Room ID
     * @param {string} userId - User ID (wallet address)
     * @returns {object|null} Speaker data if found, null otherwise
     */
    async getSpeakerByUserId(roomId, userId) {
        const key = `room:${roomId}:speakers`;
        const speakers = await this.redis.hgetall(key);

        for (const [socketId, dataStr] of Object.entries(speakers)) {
            try {
                const data = JSON.parse(dataStr);
                if (data.userId === userId) {
                    return { socketId, ...data };
                }
            } catch (e) {
                // Skip invalid JSON
            }
        }
        return null;
    }


    // ========== SPEAKER AUTHORIZATION SYSTEM ==========

    /**
     * Authorize a user as speaker in a room
     * @param {string} roomId - Room ID
     * @param {string} userId - User ID to authorize
     */
    async authorizeSpeaker(roomId, userId) {
        const key = `room:${roomId}:authorizedSpeakers`;
        await this.redis.sadd(key, userId);
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
    }

    /**
     * Check if user is authorized as speaker
     * @param {string} roomId - Room ID
     * @param {string} userId - User ID to check
     * @returns {boolean} True if authorized
     */
    async isSpeakerAuthorized(roomId, userId) {
        const key = `room:${roomId}:authorizedSpeakers`;
        return await this.redis.sismember(key, userId);
    }

    /**
     * Revoke speaker authorization (kick)
     * @param {string} roomId - Room ID
     * @param {string} userId - User ID to revoke
     */
    async revokeSpeakerAuth(roomId, userId) {
        const key = `room:${roomId}:authorizedSpeakers`;
        await this.redis.srem(key, userId);
    }

    /**
     * Create single-use invite token
     * @param {string} roomId - Room ID
     * @returns {string} New token
     */
    async createInviteToken(roomId) {
        const token = Math.random().toString(36).substring(2, 12);
        const key = `room:${roomId}:inviteTokens`;
        await this.redis.hset(key, token, JSON.stringify({ createdAt: Date.now(), used: false }));
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
        return token;
    }

    /**
     * Validate and consume invite token
     * @param {string} roomId - Room ID
     * @param {string} token - Token to validate
     * @returns {boolean} True if valid and unused
     */
    async consumeInviteToken(roomId, token) {
        if (!token) return false;
        const key = `room:${roomId}:inviteTokens`;
        const data = await this.redis.hget(key, token);
        if (!data) return false;

        const tokenData = JSON.parse(data);
        if (tokenData.used) return false;

        // Mark as used
        tokenData.used = true;
        await this.redis.hset(key, token, JSON.stringify(tokenData));
        return true;
    }

    /**
     * Invalidate all invite tokens (when someone is kicked)
     * @param {string} roomId - Room ID
     */
    async invalidateAllInviteTokens(roomId) {
        const key = `room:${roomId}:inviteTokens`;
        await this.redis.del(key);
    }


    // ========== CHAT HISTORY ==========

    /**
     * Store chat message
     * @param {string} roomId - Room ID
     * @param {object} message - Message object
     */
    async addChatMessage(roomId, message) {
        const key = `room:${roomId}:chat`;
        await this.redis.rpush(key, JSON.stringify(message));
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
        // Keep only last 100 messages
        await this.redis.ltrim(key, -100, -1);
    }

    /**
     * Get chat history
     * @param {string} roomId - Room ID
     * @param {number} limit - Max messages to retrieve
     * @returns {Array<object>} Array of messages
     */
    async getChatHistory(roomId, limit = 50) {
        const key = `room:${roomId}:chat`;
        const messages = await this.redis.lrange(key, -limit, -1);
        return messages.map(msg => JSON.parse(msg));
    }

    // ========== ANALYTICS & STATS ==========

    /**
     * Increment room join counter
     * @param {string} roomId - Room ID
     */
    async incrementRoomJoins(roomId) {
        const key = `stats:room:${roomId}:joins`;
        await this.redis.incr(key);
        await this.redis.expire(key, 86400); // 24 hours
    }

    /**
     * Get room join count
     * @param {string} roomId - Room ID
     * @returns {number} Join count
     */
    async getRoomJoinCount(roomId) {
        const key = `stats:room:${roomId}:joins`;
        const count = await this.redis.get(key);
        return count ? parseInt(count) : 0;
    }

    /**
     * Track active rooms (sorted set by user count)
     */
    async updateRoomPopularity(roomId, userCount) {
        const key = 'stats:rooms:popular';
        await this.redis.zadd(key, userCount, roomId);
        await this.redis.expire(key, 3600);
    }

    /**
     * Get most popular rooms
     * @param {number} limit - Number of rooms to return
     * @returns {Array<string>} Array of room IDs
     */
    async getPopularRooms(limit = 10) {
        const key = 'stats:rooms:popular';
        return await this.redis.zrevrange(key, 0, limit - 1);
    }

    // ========== WALLET ASSOCIATION ==========

    /**
     * Link wallet address to user
     * @param {string} username - Username
     * @param {string} walletAddress - 0x wallet address
     */
    async linkWallet(username, walletAddress) {
        const normalized = username.toLowerCase().trim();
        const key = `u:${normalized}`;
        await this.redis.hset(key, 'wallet', walletAddress.toLowerCase());
        return { success: true };
    }

    /**
     * Get user's wallet address
     * @param {string} username - Username
     * @returns {string|null} Wallet address or null
     */
    async getUserWallet(username) {
        const normalized = username.toLowerCase().trim();
        const key = `u:${normalized}`;
        return await this.redis.hget(key, 'wallet');
    }

    /**
     * Get username by wallet address (reverse lookup)
     * @param {string} walletAddress - Wallet address
     * @returns {string|null} Username or null
     */
    async getUserByWallet(walletAddress) {
        // Note: For production, consider maintaining a reverse index
        // This is a simple scan approach for now
        const walletLower = walletAddress.toLowerCase();
        const usernames = await this.redis.smembers('usernames:list');

        for (const username of usernames) {
            const wallet = await this.getUserWallet(username);
            if (wallet === walletLower) {
                return username;
            }
        }
        return null;
    }

    // ========== TIPPING CACHE (Off-chain for performance) ==========

    /**
     * Cache room tip total (synced from blockchain)
     * @param {string} roomId - Room ID
     * @param {string} totalAvax - Total in AVAX
     */
    async cacheRoomTipTotal(roomId, totalAvax) {
        const key = `room:${roomId}:tipTotal`;
        await this.redis.set(key, totalAvax);
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
    }

    /**
     * Get cached room tip total
     * @param {string} roomId - Room ID
     * @returns {string|null} Total in AVAX or null
     */
    async getRoomTipTotal(roomId) {
        const key = `room:${roomId}:tipTotal`;
        return await this.redis.get(key);
    }

    /**
     * Add tip to room history
     * @param {string} roomId - Room ID
     * @param {object} tipData - {txHash, tipper, amount, timestamp}
     */
    async addTipToHistory(roomId, tipData) {
        const key = `room:${roomId}:tipHistory`;
        await this.redis.lpush(key, JSON.stringify({
            ...tipData,
            timestamp: Date.now()
        }));
        await this.redis.ltrim(key, 0, 99); // Keep last 100 tips
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
    }

    /**
     * Get tip history for room
     * @param {string} roomId - Room ID
     * @param {number} limit - Max tips to return
     * @returns {Array} Array of tip objects
     */
    async getTipHistory(roomId, limit = 20) {
        const key = `room:${roomId}:tipHistory`;
        const tips = await this.redis.lrange(key, 0, limit - 1);
        return tips.map(t => JSON.parse(t));
    }

    /**
     * Track tipper in room
     * @param {string} roomId - Room ID
     * @param {string} username - Tipper username
     * @param {string} amount - Tip amount in AVAX
     */
    async trackTipper(roomId, username, amount) {
        const key = `room:${roomId}:tippers`;
        // Use sorted set with cumulative score
        await this.redis.zincrby(key, parseFloat(amount), username);
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
    }

    /**
     * Get top tippers for room
     * @param {string} roomId - Room ID
     * @param {number} limit - Number of top tippers
     * @returns {Array} Array of {username, total} sorted by total desc
     */
    async getTopTippers(roomId, limit = 10) {
        const key = `room:${roomId}:tippers`;
        const result = await this.redis.zrevrange(key, 0, limit - 1, 'WITHSCORES');

        const tippers = [];
        for (let i = 0; i < result.length; i += 2) {
            tippers.push({
                username: result[i],
                total: parseFloat(result[i + 1])
            });
        }
        return tippers;
    }

    /**
     * Store organizer wallet for room
     * @param {string} roomId - Room ID
     * @param {string} walletAddress - Organizer's wallet
     */
    async setRoomOrganizerWallet(roomId, walletAddress) {
        const key = `room:${roomId}:organizerWallet`;
        await this.redis.set(key, walletAddress.toLowerCase());
        await this.redis.expire(key, this.ROOM_CACHE_TTL);
    }

    /**
     * Get organizer wallet for room
     * @param {string} roomId - Room ID
     * @returns {string|null} Wallet address or null
     */
    async getRoomOrganizerWallet(roomId) {
        const key = `room:${roomId}:organizerWallet`;
        return await this.redis.get(key);
    }

    // ========== UTILITY ==========

    /**
     * Close Redis connection
     */
    async close() {
        await this.redis.quit();
    }

    /**
     * Flush all data (use with caution!)
     */
    async flushAll() {
        await this.redis.flushall();
    }
}

export default new RedisManager();
