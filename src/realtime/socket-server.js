import { Server } from 'socket.io';
import { validateAccessToken } from '../services/auth-service.js';
import {
  applyHandshake,
  approveContact,
  blockContact,
  getJidByChatHash,
  getFirewallSettings,
  updateFirewallSettings,
  setActiveOwnerUserId,
  hydrateFirewallFromSupabase
} from '../services/firewall-service.js';
import { routeAI } from '../model-router.js';
import { getWhatsAppStatus, sendOutgoingMessage } from '../services/whatsapp-service.js';
import { getAiConfig } from '../services/runtime-config-service.js';
import { config } from '../config.js';
import { isSupabaseEnabled } from '../supabase.js';
import { createLogger } from '../logger.js';
import {
  saveMessageToSupabase,
  deletePendingForChatFromSupabase
} from '../services/supabase-store.js';

const log = createLogger('socket');

let ioInstance = null;

export function getConnectedSocketCount() {
  return ioInstance?.sockets?.sockets?.size || 0;
}

function getCurrentStatus() {
  const wa = getWhatsAppStatus();
  const fw = getFirewallSettings();
  return {
    status: wa.status || (wa.connected ? 'CONNECTED' : 'DISCONNECTED'),
    connected: Boolean(wa.connected),
    connectedAt: wa.connectedAt || null,
    account: wa.account || null,
    model: fw.model,
    dryRun: Boolean(fw.dryRun),
    uptime: Math.floor(process.uptime())
  };
}

export function initializeSocketServer(httpServer, corsOrigins = ['*']) {
  if (ioInstance) return ioInstance;

  const normalizedOrigins = Array.isArray(corsOrigins)
    ? corsOrigins.map((o) => String(o).trim().replace(/\/+$/, '')).filter(Boolean)
    : ['*'];

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const cleanOrigin = String(origin).replace(/\/+$/, '');
        if (normalizedOrigins.includes('*') || normalizedOrigins.includes(cleanOrigin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      credentials: true
    },
    pingInterval: 25000,
    pingTimeout: 20000
  });

  // Authentication middleware: reject any connection without valid auth token
  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

    if (!token) {
      return next(new Error('Authentication error: Token required'));
    }

    const auth = validateAccessToken(token);
    if (!auth) {
      return next(new Error('Authentication error: Invalid or expired token'));
    }

    socket.user = auth.user;
    socket.session = auth.session;
    next();
  });

  io.on('connection', (socket) => {
    if (socket.user?.id) {
      setActiveOwnerUserId(socket.user.id);
      hydrateFirewallFromSupabase(socket.user.id).catch(() => {});
    }
    // Helper to guard events against unauthenticated sockets and unhandled throws
    const requireAuth = (handler) => {
      return async (...args) => {
        if (!socket.user) {
          socket.emit('error', { code: 'UNAUTHORIZED', message: 'Authentication required' });
          return;
        }
        try {
          return await handler(...args);
        } catch (err) {
          log.error('Unhandled socket handler error', { error: err?.message || String(err) });
          socket.emit('error', {
            code: 'INTERNAL_ERROR',
            message: process.env.NODE_ENV === 'production' ? 'Internal socket error' : (err?.message || 'Socket error')
          });
        }
      };
    };

    // Client -> Server: handshake
    // Atomically replaces server's in-RAM whitelist, block list, and chatHash -> JID reverse map.
    socket.on('handshake', requireAuth((data = {}) => {
      applyHandshake(data);
      socket.emit('status', getCurrentStatus());
    }));

    // Client -> Server: approve
    socket.on('approve', requireAuth(({ chatHash, jid } = {}) => {
      if (!chatHash) {
        socket.emit('error', { code: 'INVALID_PAYLOAD', message: 'chatHash is required for approve' });
        return;
      }
      approveContact(chatHash, jid, socket.user?.id);
      if (isSupabaseEnabled()) {
        deletePendingForChatFromSupabase({ chatHash, userId: socket.user?.id }).catch(() => {});
      }
    }));

    // Client -> Server: block
    socket.on('block', requireAuth(({ chatHash } = {}) => {
      if (!chatHash) {
        socket.emit('error', { code: 'INVALID_PAYLOAD', message: 'chatHash is required for block' });
        return;
      }
      blockContact(chatHash, socket.user?.id);
    }));

    // Client -> Server: send
    socket.on('send', requireAuth(async ({ chatHash, body } = {}) => {
      if (!chatHash || !body) {
        socket.emit('error', { code: 'INVALID_PAYLOAD', message: 'chatHash and body are required to send' });
        return;
      }

      const jid = getJidByChatHash(chatHash);
      if (!jid) {
        socket.emit('error', { code: 'UNKNOWN_CHAT', message: 'Chat hash not recognized in reverse map' });
        return;
      }

      const fw = getFirewallSettings();
      if (fw.dryRun) {
        log.debug('Dry-run send suppressed', { chatHash });
        socket.emit('sent', { id: `sim-${Date.now()}` });
        return;
      }

      try {
        const sent = await sendOutgoingMessage(jid, body);
        const sentId = sent?.key?.id || `msg-${Date.now()}`;
        if (isSupabaseEnabled()) {
          saveMessageToSupabase({
            id: sentId,
            userId: socket.user?.id,
            chatHash,
            fromLabel: 'Valtry AI',
            role: 'assistant',
            body,
            ts: Date.now()
          }).catch(() => {});
        }
        socket.emit('sent', { id: sentId });
      } catch (err) {
        socket.emit('error', { code: 'SEND_FAILED', message: err.message });
      }
    }));

    // Client -> Server: prompt
    // Calls routeAI and emits reply with matching correlationId. Stores nothing after emitting.
    socket.on('prompt', requireAuth(async ({ correlationId, chatHash, messages, hasMedia, systemPrompt } = {}) => {
      if (!correlationId || !Array.isArray(messages)) {
        socket.emit('error', { code: 'INVALID_PAYLOAD', message: 'correlationId and messages array are required' });
        return;
      }

      try {
        const ai = getAiConfig();
        const activeSystemPrompt = (
          (typeof systemPrompt === 'string' && systemPrompt.trim()) ||
          ai?.systemPrompt ||
          config.systemPrompt ||
          ''
        ).trim();

        let finalMessages = [...messages];
        const existingSystemIdx = finalMessages.findIndex((m) => m && m.role === 'system');
        if (existingSystemIdx >= 0) {
          if (!finalMessages[existingSystemIdx].content && activeSystemPrompt) {
            finalMessages[existingSystemIdx] = { role: 'system', content: activeSystemPrompt };
          }
        } else if (activeSystemPrompt) {
          finalMessages.unshift({ role: 'system', content: activeSystemPrompt });
        }

        const result = await routeAI({ messages: finalMessages, hasMedia: Boolean(hasMedia) });
        socket.emit('reply', {
          correlationId,
          text: result.text,
          model: result.model
        });
      } catch (err) {
        socket.emit('error', { code: 'AI_FAILED', message: err.message });
      }
    }));

    // Client -> Server: command
    // command "status" replies with the status event.
    // command "reset" is handled client-side only; server ignores it.
    socket.on('command', requireAuth(({ type, payload } = {}) => {
      if (type === 'status') {
        socket.emit('status', getCurrentStatus());
      } else if (type === 'model') {
        if (payload?.model || typeof payload === 'string') {
          updateFirewallSettings({ model: payload?.model || payload });
        }
        socket.emit('status', getCurrentStatus());
      } else if (type === 'reset') {
        // Handled client-side only; server ignores it.
      }
    }));
  });

  ioInstance = io;
  return ioInstance;
}

export function getSocketIO() {
  return ioInstance;
}
