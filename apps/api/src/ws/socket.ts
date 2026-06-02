/**
 * apps/api/src/ws/socket.ts
 *
 * Socket.io server + Redis pub/sub bridge.
 *
 * Flow:
 *   1. Browser connects via Socket.io and emits 'subscribe' with a submissionId
 *   2. Server puts the socket into a room named after that submissionId
 *   3. Judge Worker publishes updates to Redis channel: "submission:<submissionId>"
 *   4. Server receives from Redis and forwards to every socket in that room
 *
 * Message format (Redis → Socket → Browser):
 *   Status update:  { type: 'status',  status: 'COMPILING' }
 *   Final verdict:  { type: 'verdict', status: 'ACCEPTED', verdict: '...', ... }
 */

import { Server as SocketIOServer } from 'socket.io';
import type { Server as HTTPServer } from 'http';
import IORedis from 'ioredis';

const ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
];

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

export function initSocket(httpServer: HTTPServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin:      ALLOWED_ORIGINS,
      credentials: true,
    },
    // Use WebSocket first, fall back to long-polling
    transports: ['websocket', 'polling'],
  });

  // ── Redis subscriber ───────────────────────────────────────────────────────
  // Separate connection — a Redis connection in subscribe mode cannot issue
  // other commands, so we always use a dedicated subscriber instance.
  const subscriber = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });

  // Pattern-subscribe to ALL submission channels: "submission:<id>"
  subscriber.psubscribe('submission:*', (err) => {
    if (err) console.error('[WS] Redis psubscribe error:', err);
    else     console.log('[WS] Subscribed to Redis channel pattern: submission:*');
  });

  subscriber.on('pmessage', (_pattern: string, channel: string, message: string) => {
    // channel = "submission:<submissionId>"
    const submissionId = channel.slice('submission:'.length);
    try {
      const data = JSON.parse(message);
      // Broadcast to every browser tab listening to this submission
      io.to(`submission:${submissionId}`).emit('submission:update', data);
    } catch (e) {
      console.error('[WS] Failed to parse Redis message:', e);
    }
  });

  // ── Socket event handlers ──────────────────────────────────────────────────
  io.on('connection', (socket) => {
    console.log(`[WS] Client connected: ${socket.id}`);

    // Client subscribes to a specific submission's updates
    socket.on('subscribe', (submissionId: string) => {
      if (typeof submissionId !== 'string' || !submissionId) return;
      socket.join(`submission:${submissionId}`);
      console.log(`[WS] Socket ${socket.id} → subscribed to submission:${submissionId}`);
    });

    socket.on('disconnect', (reason) => {
      console.log(`[WS] Client disconnected: ${socket.id} (${reason})`);
    });
  });

  return io;
}
