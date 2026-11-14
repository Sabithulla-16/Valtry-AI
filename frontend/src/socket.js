import { io } from 'socket.io-client';
import { getAccessToken } from './api';

let socketInstance = null;
const listeners = new Map();

export function getSocket() {
  if (!socketInstance) {
    const token = getAccessToken();
    socketInstance = io(window.location.origin, {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000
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

export function refreshSocketAuth() {
  if (socketInstance) {
    socketInstance.auth = { token: getAccessToken() };
    socketInstance.disconnect().connect();
  }
}
