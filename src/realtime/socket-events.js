import { getSocketIO } from './socket-server.js';

/**
 * Server -> Client event emitters conforming strictly to the contract:
 * - qr { qr }
 * - status { connected, model, dryRun, uptime }
 * - message { id, chatHash, from, body, media?, ts }
 * - pending { id, from, body, ts }
 * - reply { correlationId, text, model }
 * - sent { id }
 * - error { code, message }
 * - health { disconnectRate, failedRate, deliveryRate, warmupDay }
 */

export function emitQr(payload) {
  const io = getSocketIO();
  if (io) io.emit('qr', payload);
}

export function emitStatus(payload) {
  const io = getSocketIO();
  if (io) io.emit('status', payload);
}

export function emitMessage(payload) {
  const io = getSocketIO();
  if (io) io.emit('message', payload);
}

export function emitPending(payload) {
  const io = getSocketIO();
  if (io) io.emit('pending', payload);
}

export function emitReply(payload) {
  const io = getSocketIO();
  if (io) io.emit('reply', payload);
}

export function emitSent(payload) {
  const io = getSocketIO();
  if (io) io.emit('sent', payload);
}

export function emitError(payload) {
  const io = getSocketIO();
  if (io) io.emit('error', payload);
}

export function emitHealth(payload) {
  const io = getSocketIO();
  if (io) io.emit('health', payload);
}
