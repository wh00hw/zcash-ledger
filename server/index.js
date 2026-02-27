/* global process */
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import mediasoup from 'mediasoup';
import dns from 'dns';
import util from 'util';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import path from 'path';
import { fileURLToPath } from 'url';
import redis from './redis-manager.js';
import tippingService from './tipping-service.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const lookup = util.promisify(dns.lookup);

// --- CONFIGURATION ---
const PUBLIC_TUNNEL_ADDRESS = process.env.MEDIASOUP_ANNOUNCED_ADDRESS;
const MEDIASOUP_PORT = process.env.MEDIASOUP_LISTEN_PORT || 4000;
const SERVER_PORT = process.env.SERVER_PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'eavesdrop-secret-key-change-in-production';

// --- UTILITY FUNCTIONS ---
const formatAddress = (address) => {
    if (!address) return '';
    if (address.length < 10) return address;
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
};

const app = express();

// --- ZERO-LOG PRIVACY MIDDLEWARE ---
// 1. Scrub Request Objects
app.use((req, res, next) => {
    // Overwrite IP information immediately
    Object.defineProperty(req, 'ip', { value: '0.0.0.0', writable: true });
    Object.defineProperty(req, 'ips', { value: [], writable: true });
    if (req.headers['x-forwarded-for']) req.headers['x-forwarded-for'] = '0.0.0.0';
    if (req.headers['x-real-ip']) req.headers['x-real-ip'] = '0.0.0.0';
    next();
});

// 2. Global Console IP Scrubber (Stop libs from leaking IPs)
const ipRegex = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const originalLog = console.log;
const originalError = console.error;

function scrub(args) {
    return args.map(arg => {
        if (typeof arg === 'string') {
            return arg.replace(ipRegex, '[REDACTED-IP]');
        }
        return arg;
    });
}

console.log = (...args) => originalLog.apply(console, scrub(args));
console.error = (...args) => originalError.apply(console, scrub(args));

app.use((req, res, next) => {
    // --- BASIC SECURITY HEADERS ---
    // Prevent MIME-sniffing
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Prevent clickjacking
    res.setHeader('X-Frame-Options', 'DENY');
    // Enforce HTTPS (HSTS) - 1 year
    if (process.env.NODE_ENV === 'production') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    // Remove X-Powered-By
    res.removeHeader('X-Powered-By');
    next();
});

// Strict CORS in Production
const allowedOrigins = [
    process.env.VITE_SERVER_URL,
    'https://eavesdrop.stream',
    'https://www.eavesdrop.stream'
].filter(Boolean);

app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps or curl requests)
        if (!origin) return callback(null, true);

        if (process.env.NODE_ENV === 'production') {
            if (allowedOrigins.indexOf(origin) === -1) {
                return callback(new Error('CORS policy violation'), false);
            }
        }
        return callback(null, true);
    },
    methods: ["GET", "POST"],
    credentials: true
}));

// --- SERVE FRONTEND (Production) ---
// Serve static files from the 'dist' directory (located one level up in Docker: /app/dist)
const distPath = path.join(__dirname, '../dist');
app.use(express.static(distPath));

// SPA Fallback: For any route that isn't an API or static file, serve index.html
// This allows React Router to handle the routing on the client side.
// Uses regex /.*/ to be compatible with stricter path parsers in newer Express versions.
app.get(/.*/, (req, res) => {
    // Check if the request is for an API or socket, if so, don't serve HTML (optional safety)
    if (req.url.startsWith('/socket.io/')) return res.status(404).end();

    res.sendFile(path.join(distPath, 'index.html'));
});

const server = createServer(app);
const io = new Server(server, {
    cors: { origin: "*", methods: ["GET", "POST"] }
});

// --- MEDIASOUP ---
let worker;
let webRtcServer;
let tunnelInfoCache = null; // Cache to avoid DNS delays
const mediaCodecs = [
    { kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2 }
];

const rooms = {}; // Keep in-memory for mediasoup objects (router, transports)

async function startMediasoup() {
    try {
        worker = await mediasoup.createWorker({
            logLevel: 'warn',
            rtcMinPort: Number(process.env.MEDIASOUP_MIN_PORT || 4000),
            rtcMaxPort: Number(process.env.MEDIASOUP_MAX_PORT || 4999),
        });
        worker.on('died', () => {
            console.error('mediasoup worker died');
            process.exit(1);
        });

        // Resolve IP Logic
        let announcedIp = process.env.MEDIASOUP_ANNOUNCED_IP;

        // Overlay Tunnel Logic if present
        if (PUBLIC_TUNNEL_ADDRESS && !PUBLIC_TUNNEL_ADDRESS.includes('123.456')) {
            console.log("Resolving Public Tunnel Address...");
            tunnelInfoCache = await resolveTunnelAddress();
            if (tunnelInfoCache) {
                announcedIp = tunnelInfoCache.ip;
                console.log("Tunnel Resolved:", tunnelInfoCache);
            }
        }

        // Store globally for transport creation
        global.announcedIp = announcedIp;

        console.log(`Mediasoup Worker started (Port Range: ${process.env.MEDIASOUP_MIN_PORT || 4000}-${process.env.MEDIASOUP_MAX_PORT || 4999}, Announced: ${announcedIp || 'Local'})`);
    } catch (err) {
        console.error("Failed to start Mediasoup Worker:", err);
    }
}

startMediasoup();

// Helper to Resolve Tunnel Address
const resolveTunnelAddress = async () => {
    if (!PUBLIC_TUNNEL_ADDRESS || PUBLIC_TUNNEL_ADDRESS.includes('123.456')) {
        console.warn("ATTENZIONE: PUBLIC_TUNNEL_ADDRESS non configurato.");
        return null;
    }
    try {
        const [host, portStr] = PUBLIC_TUNNEL_ADDRESS.split(':');
        const { address } = await lookup(host);
        return { ip: address, port: parseInt(portStr) };
    } catch (e) {
        console.error("DNS Error:", e);
        return null;
    }
};

async function getRoomList() {
    const roomIds = await redis.getDirectoryRooms();
    const list = [];

    for (const roomId of roomIds) {
        let speakerCount = 0;
        let listenerCount = 0;
        // let roomData = rooms[roomId]; // Live object (not strictly needed here, reading from redis)

        // Get persistent data
        const cachedState = await redis.getRoomState(roomId);
        if (!cachedState) {
            // Inconsistency: in directory but no state (expired?). Cleanup?
            continue;
        }

        // Get Live Counts and Speaker Names from Redis 
        const realSpeakers = await redis.getSpeakers(roomId);
        const speakerDataList = Object.values(realSpeakers);
        speakerCount = speakerDataList.length;
        const speakerNames = speakerDataList.map(s => s.username).filter(Boolean); // Get usernames

        const totalUserCount = await redis.getRoomUserCount(roomId);
        listenerCount = Math.max(0, totalUserCount - speakerCount);

        list.push({
            id: roomId,
            name: cachedState.name,
            creator: cachedState.creator,
            creatorName: cachedState.creatorName,
            creatorUserId: cachedState.creatorUserId, // Expose Public Key for ownership check
            listeners: listenerCount,
            speakerCount: speakerCount,
            speakers: speakerNames, // Send names list
            isLive: speakerCount > 0,
            createdAt: cachedState.createdAt
        });
    }

    // Sort: Live first, then by creation date recent
    return list.sort((a, b) => {
        if (a.isLive && !b.isLive) return -1;
        if (!a.isLive && b.isLive) return 1;
        return b.createdAt - a.createdAt;
    });
}

// Helper: Send System Message
async function sendSystemMessage(roomId, text) {
    const msg = { text, isSystem: true, timestamp: Date.now() };
    await redis.addChatMessage(roomId, msg);
    io.to(roomId).emit('chat-message', msg);
}

// Helper: Broadcast Room Stats
// Helper: Broadcast Room Stats
async function broadcastRoomStats(roomId) {
    const speakerCount = await redis.getSpeakerCount(roomId);
    const totalCount = await redis.getRoomUserCount(roomId);
    const listenerCount = Math.max(0, totalCount - speakerCount);
    io.to(roomId).emit('room-stats', {
        speakerCount,
        listenerCount
    });
}

// Helper: Broadcast Speaker List (Source of Truth)
async function broadcastSpeakerList(roomId) {
    const speakersMap = await redis.getSpeakers(roomId);
    // Convert to array
    const list = Object.entries(speakersMap).map(([sid, data]) => ({
        socketId: sid,
        username: data.username || 'Unknown',
        userId: data.userId,
        pitch: data.pitch
    }));

    io.to(roomId).emit('speakers-list', list);
}

// --- SOCKET.IO ---

io.on('connection', async (socket) => {
    console.log('User connected:', socket.id);
    socket.emit('rooms-update', await getRoomList());


    // --- IDENTITY ---




    socket.on('create-room', async ({ roomName, username, userId, authType = 'wallet' }) => {
        const roomId = Math.random().toString(36).substring(7);
        const router = await worker.createRouter({ mediaCodecs });

        rooms[roomId] = {
            id: roomId,
            name: roomName,
            creator: socket.id,
            creatorUserId: userId,
            creatorName: username,
            creatorAuthType: authType, // Track if creator logged in via social or wallet
            speakers: [socket.id], // Track active speakers (Max 3)
            router,
            peers: {} // { [socketId]: { transports: [], producers: [], consumers: [] } }
        };

        socket.join(roomId);
        // Init peer entry
        rooms[roomId].peers[socket.id] = { username, transports: [], producers: [], consumers: [] };

        // === REDIS: Store session and room state ===
        await redis.setUserSession(socket.id, { username, roomId, role: 'speaker', isCreator: true, userId: userId });
        await redis.addUserToRoom(roomId, socket.id);
        await redis.addSpeaker(roomId, socket.id, -4, username, userId); // Creator is Speaker 1 with pitch -4

        // NEW: Authorize creator as speaker permanently
        await redis.authorizeSpeaker(roomId, userId);

        // NEW: Create first invite token
        const speakerToken = await redis.createInviteToken(roomId);

        await redis.cacheRoomState(roomId, {
            id: roomId,
            name: roomName,
            creator: socket.id, // Current socket
            creatorUserId: userId, // Persistent identity
            creatorName: username,
            creatorAuthType: authType, // Save auth type for tipping logic
            createdAt: Date.now()
        });

        socket.emit('room-created', { roomId, name: roomName, speakerToken, creatorAuthType: authType }); // Send token and authType to creator

        socket.emit('router-rtp-capabilities', {
            roomId,
            rtpCapabilities: router.rtpCapabilities
        });

        // Broadcast speaker list right after creation (creator should be in it)
        await broadcastSpeakerList(roomId); // Update everyone
        io.emit('rooms-update', await getRoomList());
    });

    socket.on('join-room', async ({ roomId, username, token, userId }) => { // Accept token and userId
        let room = rooms[roomId];

        // RESURRECTION LOGIC
        if (!room) {
            const cachedState = await redis.getRoomState(roomId);
            if (cachedState) {
                // Determine if we need to create a router (only if re-activating)
                // Actually, if it's not in 'rooms', we MUST create a router to support producers/consumers.
                try {
                    const router = await worker.createRouter({ mediaCodecs });
                    room = {
                        id: roomId,
                        name: cachedState.name,
                        creator: cachedState.creator, // Old socket ID (stale)
                        creatorUserId: cachedState.creatorUserId,
                        creatorName: cachedState.creatorName,
                        creatorAuthType: cachedState.creatorAuthType || 'wallet', // Preserve auth type for tipping
                        speakers: [], // Will be populated by Active speakers (redis) or resets
                        router,
                        peers: {}
                    };
                    rooms[roomId] = room;
                    console.log(`Room ${roomId} resurrected from cache`);
                } catch (err) {
                    console.error("Failed to resurrect room:", err);
                    return; // Emit error?
                }
            } else {
                // Room truly doesn't exist
                return;
            }
        }

        if (room) {
            // Update or Init Peer with Username
            if (!room.peers[socket.id]) {
                room.peers[socket.id] = { username, transports: [], producers: [], consumers: [] };
            } else {
                room.peers[socket.id].username = username;
            }
            socket.join(roomId);

            // === REDIS: Get speaker count to determine role ===
            const speakerCount = await redis.getSpeakerCount(roomId);
            const session = await redis.getUserSession(socket.id);
            const myUserId = session?.userId || userId;

            // ========== SIMPLE 3-TIER ROLE SYSTEM ==========
            // TIER 1: CREATOR → always speaker + admin (can kick/invite)
            // TIER 2: INVITED SPEAKER → has valid token, becomes speaker (can re-enter until kicked)
            // TIER 3: LISTENER → no token, can only listen

            let role = 'listener';  // Default
            let pitch = 0;
            // Case-insensitive comparison for wallet addresses
            const isCreator = (room.creatorUserId && myUserId &&
                room.creatorUserId.toLowerCase() === myUserId.toLowerCase());

            console.log(`[JOIN] User: ${username} (ID: ${myUserId}) | Room: ${roomId}`);
            console.log(`[JOIN] Creator: ${isCreator} | Token: ${!!token} | Speakers: ${speakerCount}/3`);

            // ========== TIER 1: CREATOR ==========
            if (isCreator) {
                console.log('[JOIN] ✓ CREATOR → Speaker + Admin');
                role = 'speaker';
                pitch = -4; // Creator always -4
                room.creator = socket.id;

                // CLEANUP: Remove any stale speaker entries for this userId before adding
                const staleRemoved = await redis.removeSpeakerByUserId(roomId, myUserId);
                if (staleRemoved > 0) {
                    console.log(`[JOIN] Cleaned up ${staleRemoved} stale speaker entries for userId ${myUserId}`);
                }

                if (!room.speakers.includes(socket.id)) {
                    room.speakers.push(socket.id);
                }
                await redis.addSpeaker(roomId, socket.id, pitch, username, myUserId);
            }

            // ========== TIER 2: INVITED SPEAKER ==========
            else if (token) {
                // Check if already authorized (re-entering speaker)
                const wasAuthorized = await redis.isSpeakerAuthorized(roomId, myUserId);

                if (wasAuthorized && speakerCount < 3) {
                    console.log('[JOIN] ✓ RE-ENTERING SPEAKER (was authorized)');
                    role = 'speaker';

                    // CLEANUP: Remove any stale speaker entries for this userId
                    await redis.removeSpeakerByUserId(roomId, myUserId);

                    // Assign available pitch
                    const existing = await redis.getSpeakers(roomId);
                    const used = Object.values(existing).map(s => s.pitch);

                    if (!used.includes(-4)) pitch = -4;
                    else if (!used.includes(4)) pitch = 4;
                    else if (!used.includes(-2)) pitch = -2;
                    else pitch = 0;

                    if (!room.speakers.includes(socket.id)) {
                        room.speakers.push(socket.id);
                    }
                    await redis.addSpeaker(roomId, socket.id, pitch, username, myUserId);
                }
                else if (wasAuthorized && speakerCount >= 3) {
                    // Re-entering speaker but room is FULL - reject with error
                    console.log('[JOIN] ✗ REJECTED - Re-entering speaker but room is full (3/3)');
                    socket.emit('join-failed', {
                        error: 'Room is full (maximum 3 speakers). Please try again later.'
                    });
                    return; // Exit early - don't join as listener
                }
                else if (speakerCount < 3) {
                    // Try to consume the token (first-time invite)
                    const tokenValid = await redis.consumeInviteToken(roomId, token);

                    if (tokenValid) {
                        console.log('[JOIN] ✓ NEW SPEAKER (valid token consumed)');
                        role = 'speaker';

                        // Authorize for future re-entries
                        await redis.authorizeSpeaker(roomId, myUserId);

                        // Assign available pitch
                        const existing = await redis.getSpeakers(roomId);
                        const used = Object.values(existing).map(s => s.pitch);

                        if (!used.includes(-4)) pitch = -4;
                        else if (!used.includes(4)) pitch = 4;
                        else if (!used.includes(-2)) pitch = -2;
                        else pitch = 0;

                        if (!room.speakers.includes(socket.id)) {
                            room.speakers.push(socket.id);
                        }
                        await redis.addSpeaker(roomId, socket.id, pitch, username, myUserId);
                    } else {
                        console.log('[JOIN] ✗ REJECTED - Invalid or already used token');
                        socket.emit('join-failed', {
                            error: 'This invite link is invalid or has already been used.'
                        });
                        return; // Exit early
                    }
                } else {
                    // First-time user with token but room is FULL - reject with error
                    console.log('[JOIN] ✗ REJECTED - Room is full (3/3 speakers)');
                    socket.emit('join-failed', {
                        error: 'Room is full (maximum 3 speakers). Please try again later.'
                    });
                    return; // Exit early - don't join as listener
                }
            }

            // ========== TIER 3: LISTENER ==========
            else {
                console.log('[JOIN] ○ LISTENER (no token)');
                role = 'listener';
            }

            console.log(`[JOIN] FINAL → Role: ${role} | Admin: ${isCreator} | Pitch: ${pitch}`);

            // === REDIS: Store user session and add to room ===
            await redis.setUserSession(socket.id, { username, roomId, role, isCreator, userId: myUserId });
            await redis.addUserToRoom(roomId, socket.id);
            await redis.incrementRoomJoins(roomId);
            await redis.updateRoomPopularity(roomId, await redis.getRoomUserCount(roomId));


            // Get creator's name from their session
            const creatorSession = await redis.getUserSession(room.creator);
            const creatorName = creatorSession?.username || 'Unknown';

            // If user is creator, also send the current speaker token
            let speakerToken = null;
            if (isCreator) {
                // Get the current valid token for this room
                const key = `room:${roomId}:inviteTokens`;
                const tokensData = await redis.redis.hgetall(key);
                // Find first unused token
                for (const [token, dataStr] of Object.entries(tokensData)) {
                    try {
                        const data = JSON.parse(dataStr);
                        if (!data.used) {
                            speakerToken = token;
                            break;
                        }
                    } catch (e) {
                        // Skip invalid JSON
                    }
                }
            }

            // Emit Join Success with Role/Pitch info
            socket.emit('room-joined', {
                roomId,
                creatorId: room.creator,
                creatorUserId: room.creatorUserId, // Add persistent creator ID
                creatorName,
                creatorAuthType: room.creatorAuthType || 'wallet', // For tipping logic
                name: room.name,
                role,
                assignedPitch: pitch,
                speakerToken // Will be null for non-creators
            });

            socket.emit('router-rtp-capabilities', {
                roomId,
                rtpCapabilities: room.router.rtpCapabilities
            });

            // Send existing producers
            Object.keys(room.peers).forEach(peerSocketId => {
                const peer = room.peers[peerSocketId];
                peer.producers.forEach(producer => {
                    socket.emit('new-producer', {
                        producerId: producer.id,
                        producerSocketId: peerSocketId,
                        producerName: peer.username // Send Name
                    });
                });
            });

            io.to(room.creator).emit('listener-joined', { listenerId: socket.id });

            // Notify Chat
            await sendSystemMessage(roomId, `${formatAddress(username)} joined as ${role}`);

            await broadcastRoomStats(roomId);
            // Send speaker list to the NEW user so they see who is there
            const currentSpeakers = await redis.getSpeakers(roomId);
            const speakerList = Object.entries(currentSpeakers).map(([sid, data]) => ({
                socketId: sid,
                username: data.username || 'Unknown',
                userId: data.userId,
                pitch: data.pitch
            }));
            socket.emit('speakers-list', speakerList);

            if (role === 'speaker') {
                await broadcastSpeakerList(roomId);
            }
            io.emit('rooms-update', await getRoomList());
        }
    });

    // --- SPEAKER MANAGEMENT (CREATOR ONLY) ---

    socket.on('kick-speaker', async ({ roomId, targetSocketId }) => {
        const room = rooms[roomId];
        if (!room) return;

        // Only creator can kick
        if (room.creator !== socket.id) return;

        // Get target userId before removing
        const targetSession = await redis.getUserSession(targetSocketId);
        const targetUserId = targetSession?.userId;
        const targetName = targetSession?.username || 'A speaker';

        // Remove from speakers list
        const idx = room.speakers.indexOf(targetSocketId);
        if (idx !== -1) {
            room.speakers.splice(idx, 1);
            await redis.removeSpeaker(roomId, targetSocketId);

            // NEW: Revoke speaker authorization permanently
            if (targetUserId) {
                await redis.revokeSpeakerAuth(roomId, targetUserId);
            }

            // NEW: Invalidate all existing tokens and create a new one
            await redis.invalidateAllInviteTokens(roomId);
            const newToken = await redis.createInviteToken(roomId);

            await broadcastSpeakerList(roomId); // Update list

            // Notify target to downgrade/leave
            io.to(targetSocketId).emit('kicked-as-speaker');

            // Notify others that speaker left (they should hear leave sound)
            socket.to(roomId).emit('speaker-left', { speakerId: targetSocketId });

            // System Message
            await sendSystemMessage(roomId, `${targetName} was removed from the stage`);

            // Notify creator of new token
            socket.emit('speaker-token-updated', { token: newToken });

            // Refresh room
            await broadcastRoomStats(roomId);
            io.emit('rooms-update', await getRoomList());
        }
    });

    socket.on('regenerate-speaker-link', async ({ roomId }, callback) => {
        const room = rooms[roomId];
        if (!room || room.creator !== socket.id) return;

        // Check if room is already full (3 speakers max)
        const speakerCount = await redis.getSpeakerCount(roomId);
        if (speakerCount >= 3) {
            console.log(`[REGENERATE-TOKEN] Room ${roomId} is full (3/3 speakers)`);
            return callback({ error: 'Room is full (maximum 3 speakers)' });
        }

        // Create new single-use token
        const newToken = await redis.createInviteToken(roomId);
        console.log(`[REGENERATE-TOKEN] New token created for room ${roomId} (${speakerCount}/3 speakers)`);
        callback({ token: newToken });
    });

    socket.on('validate-invite-token', async ({ roomId, token }, callback) => {
        // Validate token WITHOUT consuming it (for invite preview)
        if (!token || !roomId) {
            return callback({ valid: false, error: 'Missing token or room ID' });
        }

        const key = `room:${roomId}:inviteTokens`;
        const data = await redis.redis.hget(key, token);

        if (!data) {
            return callback({ valid: false, error: 'Invalid or expired invite link' });
        }

        const tokenData = JSON.parse(data);
        if (tokenData.used) {
            return callback({ valid: false, error: 'This invite link has already been used' });
        }

        // Get room info from cache
        const roomCache = await redis.getRoomState(roomId);

        if (!roomCache || !roomCache.name) {
            return callback({ valid: false, error: 'Room no longer exists' });
        }

        // Check if room is full
        const speakerCount = await redis.getSpeakerCount(roomId);
        if (speakerCount >= 3) {
            return callback({ valid: false, error: 'Room is full (maximum 3 speakers)' });
        }

        callback({
            valid: true,
            room: {
                id: roomId,
                name: roomCache.name,
                creatorName: roomCache.creatorName
            }
        });
    });

    socket.on('get-public-room-info', async ({ roomId }, callback) => {
        if (!roomId) return callback({ error: 'Missing Room ID' });

        const roomCache = await redis.getRoomState(roomId);
        if (!roomCache || !roomCache.name) {
            return callback({ error: 'Room no longer exists' });
        }

        callback({
            success: true,
            room: {
                id: roomId,
                name: roomCache.name,
                creatorName: roomCache.creatorName
            }
        });
    });

    socket.on('delete-room', async ({ roomId }) => {
        const room = rooms[roomId];
        if (!room) return;

        // Security Check: Only creator
        if (room.creator !== socket.id) {
            return;
        }

        // Notify everyone
        io.to(roomId).emit('room-closed');

        // Cleanup Redis
        await redis.deleteRoomState(roomId);
        // Note: Users in redis will be cleaned up when they disconnect/leave due to 'room-closed' event on client
        // But we should probably force clean if possible, or let client handle leaving.
        // Better: Client 'room-closed' should trigger 'leaveRoom' on client side which sends 'leave-room' to server?
        // No, if room is gone server-side, client 'leave-room' might miss target or be redundant.
        // Let's rely on client handling `room-closed` by resetting their state.

        // Remove from Popularity/Stats
        // (Optional: redis.zrem('stats:rooms:popular', roomId))

        // Access all sockets in room to force them out?
        const sockets = await io.in(roomId).fetchSockets();
        sockets.forEach(s => s.leave(roomId));

        // Close Router
        if (room.router) room.router.close();

        delete rooms[roomId];
        console.log(`Room ${roomId} deleted by creator.`);

        io.emit('rooms-update', await getRoomList());
    });

    // --- MEDIASOUP SIGNALING ---

    socket.on('createWebRtcTransport', async ({ roomId }, callback) => {
        const room = rooms[roomId];
        if (!room) return callback({ params: { error: 'Room not found' } });

        // Ensure peer entry exists (should have been created in join/create)
        if (!room.peers[socket.id]) room.peers[socket.id] = { transports: [], producers: [], consumers: [] };

        try {
            // TODO: Refactor global.announcedIp usage. 
            // Ideally, the announced IP should be passed via a configuration object or dependency injection
            // rather than relying on the global scope, which is considered an anti-pattern.
            const transport = await room.router.createWebRtcTransport({
                listenIps: [{ ip: '0.0.0.0', announcedIp: global.announcedIp || '127.0.0.1' }],
                initialAvailableOutgoingBitrate: 1000000,
            });

            // Transport created successfully.
            // With WebRtcServer + announcedIp, candidates are already correct.

            // Store transport reference
            if (room.peers[socket.id]) {
                room.peers[socket.id].transports.push(transport);
            } else {
                transport.close();
                return;
            }

            transport.on('dtlsstatechange', dtlsState => {
                if (dtlsState === 'closed') transport.close();
            });

            callback({
                params: {
                    id: transport.id,
                    iceParameters: transport.iceParameters,
                    iceCandidates: transport.iceCandidates,
                    dtlsParameters: transport.dtlsParameters,
                }
            });

        } catch (error) {
            console.error(error);
            callback({ params: { error: error.message } });
        }
    });

    socket.on('connectTransport', async ({ roomId, transportId, dtlsParameters }) => {
        const room = rooms[roomId];
        if (!room) return;
        const peer = room.peers[socket.id];
        if (!peer) return; // Safety check

        const transport = peer.transports.find(t => t.id === transportId);
        if (transport) await transport.connect({ dtlsParameters });
    });

    socket.on('produce', async ({ roomId, transportId, kind, rtpParameters }, callback) => {
        const room = rooms[roomId];
        if (!room) return;
        const peer = room.peers[socket.id];
        if (!peer) return;

        const transport = peer.transports.find(t => t.id === transportId);
        if (transport) {
            const producer = await transport.produce({ kind, rtpParameters });
            peer.producers.push(producer);

            console.log(`Producer created by ${socket.id} (${peer.username}) in room ${roomId}`);
            console.log(`Notifying other peers in room. Total peers: ${Object.keys(room.peers).length}`);

            // Announce to others
            socket.to(roomId).emit('new-producer', {
                producerId: producer.id,
                producerSocketId: socket.id,
                producerName: peer.username // Send Name
            });

            callback({ id: producer.id });
        }
    });

    socket.on('consume', async ({ roomId, transportId, producerId, rtpCapabilities }, callback) => {
        const room = rooms[roomId];
        if (!room) return;
        const peer = room.peers[socket.id];
        if (!peer) return;

        const router = room.router;
        if (router.canConsume({ producerId, rtpCapabilities })) {
            const transport = peer.transports.find(t => t.id === transportId);
            if (!transport) return;

            const consumer = await transport.consume({
                producerId,
                rtpCapabilities,
                paused: true,
            });

            peer.consumers.push(consumer);

            callback({
                params: {
                    id: consumer.id,
                    producerId,
                    kind: consumer.kind,
                    rtpParameters: consumer.rtpParameters,
                }
            });
            await consumer.resume();
        }
    });


    // --- CHAT & DISCONNECT ---

    socket.on('send-message', async ({ roomId, message, username, replyTo }) => {
        const msg = { text: message, username, replyTo, timestamp: Date.now() };

        // === REDIS: Store chat message ===
        await redis.addChatMessage(roomId, msg);

        io.to(roomId).emit('chat-message', msg);
    });

    socket.on('disconnect', async (reason) => {
        console.log(`User disconnected: ${socket.id} (Reason: ${reason})`);

        // === REDIS: Get user session to find their room ===
        const session = await redis.getUserSession(socket.id);

        // Find room user was in
        let targetRoomId = session?.roomId || null;

        if (!targetRoomId) {
            // Fallback to in-memory search
            Object.values(rooms).forEach(room => {
                if (room.peers[socket.id]) {
                    targetRoomId = room.id;
                }
            });
        }

        if (targetRoomId && rooms[targetRoomId]) {
            const room = rooms[targetRoomId];

            // Close Transports/Producers/Consumers
            if (room.peers[socket.id]) {
                const peer = room.peers[socket.id];
                peer.consumers.forEach(c => c.close());
                peer.producers.forEach(p => p.close());
                peer.transports.forEach(t => t.close());
                delete room.peers[socket.id];
            }

            // REMOVE FROM SPEAKERS ARRAY
            const speakerIndex = room.speakers.indexOf(socket.id);
            if (speakerIndex !== -1) {
                room.speakers.splice(speakerIndex, 1);
                console.log(`Speaker ${socket.id} removed. Remaining speakers:`, room.speakers);

                // === REDIS: Remove from speakers ===
                await redis.removeSpeaker(targetRoomId, socket.id);
                await broadcastSpeakerList(targetRoomId); // Update list
                io.to(targetRoomId).emit('speaker-left', { speakerId: socket.id });
            }

            // === REDIS: Cleanup user session and room membership ===
            await redis.removeUserFromRoom(targetRoomId, socket.id);
            if (session?.username) {
                await redis.releaseUsername(session.username);
            }
            await redis.deleteUserSession(socket.id);
            await redis.updateRoomPopularity(targetRoomId, await redis.getRoomUserCount(targetRoomId));

            // HIBERNATION LOGIC INSTEAD OF DESTRUCTION
            const remainingPeers = Object.keys(room.peers).length;
            if (remainingPeers === 0) {
                // Close room resources but KEEP in Redis
                console.log(`Room ${targetRoomId} hibernating (empty).`);
                if (room.router) room.router.close();
                delete rooms[targetRoomId];
                io.emit('rooms-update', await getRoomList());
            } else {
                if (session?.username) {
                    sendSystemMessage(targetRoomId, `${formatAddress(session.username)} left the room`);
                }
                io.to(targetRoomId).emit('listener-left', { listenerId: socket.id });
                await broadcastRoomStats(targetRoomId);
                io.emit('rooms-update', await getRoomList());
            }
        }
    });
    socket.on('leave-room', async () => {
        console.log('User leaving room:', socket.id);

        // === REDIS: Get user session ===
        const session = await redis.getUserSession(socket.id);
        let targetRoomId = session?.roomId || null;

        if (!targetRoomId) {
            // Fallback to in-memory search
            Object.values(rooms).forEach(room => {
                if (room.peers[socket.id]) {
                    targetRoomId = room.id;
                }
            });
        }

        if (targetRoomId && rooms[targetRoomId]) {
            const room = rooms[targetRoomId];

            // Close Transports/Producers/Consumers
            if (room.peers[socket.id]) {
                const peer = room.peers[socket.id];
                peer.consumers.forEach(c => c.close());
                peer.producers.forEach(p => p.close());
                peer.transports.forEach(t => t.close());
                delete room.peers[socket.id];
            }

            // REMOVE FROM SPEAKERS ARRAY
            const speakerIndex = room.speakers.indexOf(socket.id);
            if (speakerIndex !== -1) {
                room.speakers.splice(speakerIndex, 1);
                console.log(`Speaker ${socket.id} left. Remaining speakers:`, room.speakers);

                // === REDIS: Remove from speakers ===
                await redis.removeSpeaker(targetRoomId, socket.id);
                await broadcastSpeakerList(targetRoomId); // Update list
                io.to(targetRoomId).emit('speaker-left', { speakerId: socket.id });
            }

            // === REDIS: Cleanup user session and room membership ===
            await redis.removeUserFromRoom(targetRoomId, socket.id);
            if (session?.username) {
                await redis.releaseUsername(session.username);
            }
            await redis.deleteUserSession(socket.id);
            await redis.updateRoomPopularity(targetRoomId, await redis.getRoomUserCount(targetRoomId));

            // HIBERNATION LOGIC
            const remainingPeers = Object.keys(room.peers).length;
            if (remainingPeers === 0) {
                console.log(`Room ${targetRoomId} hibernating (empty).`);
                if (room.router) room.router.close();
                delete rooms[targetRoomId];
            } else {
                if (session?.username) {
                    sendSystemMessage(targetRoomId, `${formatAddress(session.username)} left the room`);
                }
                io.to(targetRoomId).emit('listener-left', { listenerId: socket.id });
                await broadcastRoomStats(targetRoomId);
            }
            io.emit('rooms-update', await getRoomList());
        }
    });
});

// ========== TIPPING SOCKET EVENTS ==========
// Note: These are outside the main io.on('connection') to avoid deep nesting
// We add them to each socket in a separate connection handler

io.on('connection', (socket) => {
    // --- WALLET MANAGEMENT ---

    socket.on('link-wallet', async ({ walletAddress, signature, message }, callback) => {
        try {
            const session = await redis.getUserSession(socket.id);
            if (!session?.username) {
                return callback({ success: false, error: 'Not authenticated' });
            }

            // Verify signature matches the wallet address
            // The client signs a message like "Link wallet to Eavesdrop: <username>"
            const { ethers } = await import('ethers');
            const expectedMessage = message || `Link wallet to Eavesdrop: ${session.username}`;
            const recoveredAddress = ethers.verifyMessage(expectedMessage, signature);

            if (recoveredAddress.toLowerCase() !== walletAddress.toLowerCase()) {
                return callback({ success: false, error: 'Invalid signature' });
            }

            // Store wallet association
            await redis.linkWallet(session.username, walletAddress);
            console.log(`[WALLET] ${session.username} linked wallet ${walletAddress.slice(0, 10)}...`);

            callback({ success: true, wallet: walletAddress });
        } catch (error) {
            console.error('[WALLET] link-wallet error:', error.message);
            callback({ success: false, error: 'Failed to link wallet' });
        }
    });

    socket.on('login-wallet', async ({ address, signature, message, authType = 'wallet' }, callback) => {
        try {
            if (authType === 'wallet') {
                // Standard wallet signature verification
                const { ethers } = await import('ethers');
                const recoveredAddress = ethers.verifyMessage(message, signature);

                if (recoveredAddress.toLowerCase() !== address.toLowerCase()) {
                    return callback({ success: false, error: 'Invalid signature' });
                }
            } else if (authType === 'social') {
                // Social login (embedded wallet) - verify hash instead
                // The signature is a SHA-256 hash of (address.toLowerCase() + message)
                const crypto = await import('crypto');
                const expectedHash = '0x' + crypto.createHash('sha256')
                    .update(address.toLowerCase() + message)
                    .digest('hex');

                if (signature !== expectedHash) {
                    console.log('[AUTH] Social auth hash mismatch:', signature, 'vs', expectedHash);
                    return callback({ success: false, error: 'Invalid social auth' });
                }
                console.log('[AUTH] Social login verified for:', address);
            } else {
                return callback({ success: false, error: 'Unknown auth type' });
            }

            // Check if user exists
            let username = await redis.getUserByWallet(address);
            let userId = username;

            if (!username) {
                // Auto-register using address as username
                username = address;
                userId = address;

                // Register user (Simplified)
                await redis.ensureUser(username, userId);
                // Link wallet
                await redis.linkWallet(username, address);
                console.log(`[AUTH] Auto-registered wallet user: ${username}`);
            } else {
                // Existing user - ensure profile is sane
                await redis.ensureUser(username, username);
            }

            // Set session
            await redis.setUserSession(socket.id, { username, userId });

            // Generate token
            const sessionToken = jwt.sign(
                { username, userId },
                JWT_SECRET,
                { expiresIn: '30d' }
            );

            console.log(`[AUTH] Wallet login successful: ${username}`);
            callback({ success: true, username, userId, sessionToken });

        } catch (error) {
            console.error('[AUTH] login-wallet error:', error.message);
            callback({ success: false, error: 'Login failed' });
        }
    });

    socket.on('get-wallet', async (callback) => {
        try {
            const session = await redis.getUserSession(socket.id);
            if (!session?.username) {
                return callback({ wallet: null });
            }

            const wallet = await redis.getUserWallet(session.username);
            callback({ wallet });
        } catch (error) {
            callback({ wallet: null });
        }
    });

    // --- TIPPING OPERATIONS ---

    socket.on('get-tipping-config', async (callback) => {
        if (!tippingService.isReady()) {
            return callback({ enabled: false });
        }

        try {
            const constants = await tippingService.getContractConstants();
            const chainId = await tippingService.getChainId();

            callback({
                enabled: true,
                contractAddress: tippingService.getContractAddress(),
                chainId,
                ...constants
            });
        } catch (error) {
            callback({ enabled: false, error: error.message });
        }
    });

    socket.on('prepare-tip', async ({ roomId, amount }, callback) => {
        if (!tippingService.isReady()) {
            return callback({ success: false, error: 'Tipping not available' });
        }

        try {
            const session = await redis.getUserSession(socket.id);
            if (!session?.username) {
                return callback({ success: false, error: 'Not authenticated' });
            }

            // Get room state to find organizer wallet
            const roomState = await redis.getRoomState(roomId);
            if (!roomState) {
                return callback({ success: false, error: 'Room not found' });
            }

            // Get organizer's wallet
            let organizerWallet = await redis.getRoomOrganizerWallet(roomId);

            if (!organizerWallet) {
                // Try to get from the creator's linked wallet
                const creatorWallet = await redis.getUserWallet(roomState.creatorName);
                if (!creatorWallet) {
                    return callback({
                        success: false,
                        error: 'Room organizer has not linked a wallet yet'
                    });
                }
                organizerWallet = creatorWallet;
                // Cache it for future tips
                await redis.setRoomOrganizerWallet(roomId, organizerWallet);
            }

            // Build unsigned transaction
            const txData = tippingService.buildTipTransaction(roomId, organizerWallet, amount);
            if (!txData) {
                return callback({ success: false, error: 'Failed to build transaction' });
            }

            callback({
                success: true,
                transaction: txData,
                roomId,
                amount,
                organizerWallet
            });
        } catch (error) {
            console.error('[TIPPING] prepare-tip error:', error.message);
            callback({ success: false, error: 'Failed to prepare tip' });
        }
    });

    socket.on('tip-confirmed', async ({ roomId, txHash, amount }) => {
        try {
            const session = await redis.getUserSession(socket.id);
            if (!session?.username) return;

            // HANDLE ROOM CLOSURE / WITHDRAWAL
            if (amount === 'WITHDRAW') {
                console.log(`[TIPPING] Verifying withdrawal for room ${roomId} (tx: ${txHash})`);
                const verification = await tippingService.verifyWithdrawalTransaction(txHash);

                if (verification.verified) {
                    console.log(`[TIPPING] Withdrawal verified for room ${roomId}. Closing room...`);

                    // 1. Notify Room to close (clients navigate away)
                    io.to(roomId).emit('room-closed');

                    // 2. Clear Redis state
                    await redis.deleteRoomState(roomId);

                    // 3. Cleanup Buffer/Mediasoup memory
                    if (rooms[roomId]) {
                        console.log(`[ROOM] Closing router for ${roomId}`);
                        try {
                            if (rooms[roomId].router) rooms[roomId].router.close();
                        } catch (e) { console.error('Error closing router:', e); }
                        delete rooms[roomId];
                    }

                    // 4. Update Lobby for everyone
                    io.emit('rooms-update', await getRoomList());

                    return;
                } else {
                    console.warn(`[TIPPING] Withdrawal verification failed: ${verification.reason}`);
                    return;
                }
            }

            // Verify the transaction on-chain
            const verification = await tippingService.verifyTipTransaction(txHash);

            if (!verification?.verified) {
                console.warn(`[TIPPING] Unverified tip from ${session.username}: ${txHash}`);
                return;
            }

            // Update off-chain cache
            await redis.addTipToHistory(roomId, {
                txHash,
                tipper: session.username,
                amount: verification.amount
            });
            await redis.trackTipper(roomId, session.username, verification.amount);

            // Update room tip total from chain
            // Retrieve organizer wallet for ID derivation
            const organizerWallet = await redis.getRoomOrganizerWallet(roomId);
            const roomInfo = await tippingService.getRoomInfo(roomId, organizerWallet);

            if (roomInfo) {
                await redis.cacheRoomTipTotal(roomId, roomInfo.totalTipped);
            }

            // Broadcast tip to room
            io.to(roomId).emit('tip-received', {
                tipper: session.username,
                amount: verification.amount,
                txHash,
                totalTipped: roomInfo?.totalTipped || '0'
            });

            // PERSIST ROOM: Remove TTLs now that it has value
            await redis.persistRoom(roomId);

            // Send Chat Notification
            await sendSystemMessage(roomId, `🏆 ${session.username} tipped ${verification.amount} AVAX!`);

            console.log(`[TIPPING] ${session.username} tipped ${verification.amount} AVAX to room ${roomId}`);
        } catch (error) {
            console.error('[TIPPING] tip-confirmed error:', error.message);
        }
    });

    socket.on('get-room-tips', async ({ roomId }, callback) => {
        try {
            // Try cache first
            let total = await redis.getRoomTipTotal(roomId);

            // If no cache and tipping service available, fetch from chain
            if (!total && tippingService.isReady()) {
                const organizerWallet = await redis.getRoomOrganizerWallet(roomId);
                const roomInfo = await tippingService.getRoomInfo(roomId, organizerWallet);

                if (roomInfo) {
                    total = roomInfo.totalTipped;
                    await redis.cacheRoomTipTotal(roomId, total);
                }
            }

            const topTippers = await redis.getTopTippers(roomId, 5);
            const recentTips = await redis.getTipHistory(roomId, 10);

            callback({
                total: total || '0',
                topTippers,
                recentTips
            });
        } catch (error) {
            callback({ total: '0', topTippers: [], recentTips: [] });
        }
    });

    // --- ORGANIZER WITHDRAWAL (DIRECT) ---

    socket.on('prepare-withdraw', async ({ roomId }, callback) => {
        if (!tippingService.isReady()) {
            return callback({ success: false, error: 'Tipping not available' });
        }

        try {
            const session = await redis.getUserSession(socket.id);
            const roomState = await redis.getRoomState(roomId);

            // Case-insensitive comparison for wallet addresses
            const isAuthorized = roomState && session?.userId && roomState.creatorUserId &&
                session.userId.toLowerCase() === roomState.creatorUserId.toLowerCase();

            if (!isAuthorized) {
                console.log('[TIPPING] Withdraw not authorized:', {
                    sessionUserId: session?.userId,
                    creatorUserId: roomState?.creatorUserId
                });
                return callback({ success: false, error: 'Not authorized' });
            }

            const transaction = tippingService.buildCloseAndWithdrawTransaction(roomId);
            if (!transaction) {
                return callback({ success: false, error: 'Failed to build transaction' });
            }

            callback({
                success: true,
                transaction
            });
        } catch (error) {
            console.error('[TIPPING] prepare-withdraw error:', error.message);
            callback({ success: false, error: 'Failed to prepare withdrawal' });
        }
    });
});


server.listen(SERVER_PORT, () => {
    console.log(`MEDIASOUP SERVER (TCP MODE) RUNNING ON PORT ${SERVER_PORT}`);

    // Initialize Tipping Service
    tippingService.initialize().then(success => {
        if (success) console.log('✅ Tipping Service Initialized');
        else console.log('⚠️ Tipping Service Failed to Initialize (Check Contract Address)');
    });
});
