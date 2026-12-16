import { io } from 'socket.io-client';
import { API_BASE_URL, getAccessToken } from './api';
import { getHandshakePayload } from './db';

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || API_BASE_URL || window.location.origin).trim();

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      auth: (cb) => {
        cb({ token: getAccessToken() });
      },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000
    });

    // On every connect AND reconnect, read Dexie and emit handshake to restore server RAM
    socketInstance.on('connect', async () => {
      try {
        const payload = await getHandshakePayload();
        socketInstance.emit('handshake', payload);
      } catch (err) {
        console.warn('[Socket.IO] Failed to emit handshake on connect:', err);
      }
    });

    socketInstance.on('connect_error', (err) => {
      console.warn('[Socket.IO] Connection error:', err.message);
    });
  }
  return socketInstance;
}

export function subscribeSocketEvent(event, callback) {
  const socket = getSocket();
  socket.on(event, callback);
  return () => {
    socket.off(event, callback);
  };
}

export function emitHandshake(payload) {
  const socket = getSocket();
  socket.emit('handshake', payload);
}

export function emitApprove(chatHash, jid) {
  const socket = getSocket();
  socket.emit('approve', { chatHash, jid });
}

export function emitBlock(chatHash) {
  const socket = getSocket();
  socket.emit('block', { chatHash });
}

export function emitSend(chatHashOrObj, body) {
  const socket = getSocket();
  if (typeof chatHashOrObj === 'object' && chatHashOrObj !== null) {
    socket.emit('send', chatHashOrObj);
  } else {
    socket.emit('send', { chatHash: chatHashOrObj, body });
  }
}

export function emitPrompt(correlationIdOrObj, chatHash, messages, hasMedia = false) {
  const socket = getSocket();
  if (typeof correlationIdOrObj === 'object' && correlationIdOrObj !== null) {
    socket.emit('prompt', correlationIdOrObj);
  } else {
    socket.emit('prompt', { correlationId: correlationIdOrObj, chatHash, messages, hasMedia });
  }
}

export function emitCommand(type, payload) {
  const socket = getSocket();
  socket.emit('command', { type, payload });
}

export function refreshSocketAuth() {
  if (socketInstance) {
    socketInstance.auth = (cb) => cb({ token: getAccessToken() });
    socketInstance.disconnect();
    socketInstance.connect();
  }
}
