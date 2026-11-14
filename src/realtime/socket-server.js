import { Server } from 'socket.io';
import { validateAccessToken } from '../services/auth-service.js';

let ioInstance = null;

export function initializeSocketServer(httpServer, corsOrigins = ['*']) {
  if (ioInstance) return ioInstance;

  const io = new Server(httpServer, {
    cors: {
      origin: Array.isArray(corsOrigins) && corsOrigins.includes('*') ? '*' : corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      credentials: true
    },
    pingInterval: 25000,
    pingTimeout: 20000
  });

  // Authentication middleware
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
    // Rooms subscription
    socket.on('dashboard.subscribe', () => {
      socket.join('dashboard');
    });

    socket.on('whatsapp.subscribe', () => {
      socket.join('whatsapp');
    });

    socket.on('contacts.subscribe', () => {
      socket.join('contacts');
    });

    socket.on('system.ping', () => {
      socket.emit('system.pong', { timestamp: Date.now() });
    });
  });

  ioInstance = io;
  return ioInstance;
}

export function getSocketIO() {
  return ioInstance;
}
