import { getSocketIO } from './socket-server.js';

export function emitSocketEvent(eventName, payload) {
  try {
    const io = getSocketIO();
    if (!io) return;

    const envelope = {
      event: eventName,
      data: payload,
      timestamp: new Date().toISOString()
    };

    io.emit(eventName, envelope);

    if (eventName.startsWith('whatsapp.')) {
      io.to('whatsapp').emit(eventName, envelope);
    } else if (eventName.startsWith('contact.')) {
      io.to('contacts').emit(eventName, envelope);
    } else if (eventName.startsWith('dashboard.') || eventName === 'dashboard.statistics.updated') {
      io.to('dashboard').emit(eventName, envelope);
    }
  } catch (error) {
    console.warn(`[Socket.IO] Error emitting event ${eventName}:`, error.message);
  }
}
