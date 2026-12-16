process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { io as Client } from 'socket.io-client';
import { setupAdmin, login, getOrCreateSetupSecret, resetAuthState } from '../src/services/auth-service.js';
import { initializeSocketServer } from '../src/realtime/socket-server.js';
import { emitQr, emitStatus, emitMessage, emitPending, emitSent, emitError, emitHealth } from '../src/realtime/socket-events.js';

console.log('Testing Authenticated Socket.IO Integration...');
resetAuthState();

const secret = await getOrCreateSetupSecret();
await setupAdmin({
  username: 'socket-admin',
  password: 'SocketPassword123!',
  setupSecret: secret
});

const loginRes = login({ username: 'socket-admin', password: 'SocketPassword123!' });
const validToken = loginRes.accessToken;

const app = express();
const server = http.createServer(app);
initializeSocketServer(server, ['*']);

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const serverUrl = `http://127.0.0.1:${port}`;

// 1. Connection without token must fail
await new Promise((resolve) => {
  const socket = Client(serverUrl, {
    transports: ['websocket'],
    reconnection: false
  });
  socket.on('connect_error', (err) => {
    assert.ok(err.message.includes('Authentication error'));
    socket.close();
    resolve();
  });
});

// 2. Connection with invalid token must fail
await new Promise((resolve) => {
  const socket = Client(serverUrl, {
    auth: { token: 'invalid-token-123' },
    transports: ['websocket'],
    reconnection: false
  });
  socket.on('connect_error', (err) => {
    assert.ok(err.message.includes('Authentication error'));
    socket.close();
    resolve();
  });
});

// 3. Connection with valid token must succeed
const clientSocket = Client(serverUrl, {
  auth: { token: validToken },
  transports: ['websocket'],
  reconnection: false
});

await new Promise((resolve, reject) => {
  clientSocket.on('connect', resolve);
  clientSocket.on('connect_error', reject);
});

// 4. Test handshake -> receives status
const statusReceived = new Promise((resolve) => {
  clientSocket.on('status', (data) => {
    assert.ok(typeof data.connected === 'boolean');
    assert.ok(typeof data.uptime === 'number');
    assert.ok('dryRun' in data);
    assert.ok('model' in data);
    resolve();
  });
});

clientSocket.emit('handshake', {
  whitelistHashes: ['hash-1'],
  blockHashes: ['hash-2'],
  contacts: [{ chatHash: 'hash-1', jid: '12345@s.whatsapp.net' }],
  settings: { dryRun: true, model: 'llama-3.3-70b-versatile' }
});

await statusReceived;

// 5. Test command: status
const commandStatusReceived = new Promise((resolve) => {
  clientSocket.once('status', (data) => {
    assert.equal(data.dryRun, true);
    assert.equal(data.model, 'llama-3.3-70b-versatile');
    resolve();
  });
});
clientSocket.emit('command', { type: 'status' });
await commandStatusReceived;

// 6. Test send in dryRun mode -> receives sent
const sentReceived = new Promise((resolve) => {
  clientSocket.once('sent', (data) => {
    assert.ok(data.id.startsWith('sim-'));
    resolve();
  });
});
clientSocket.emit('send', { chatHash: 'hash-1', body: 'Hello world' });
await sentReceived;

// 7. Test approve & block
clientSocket.emit('approve', { chatHash: 'hash-3', jid: '67890@s.whatsapp.net' });
clientSocket.emit('block', { chatHash: 'hash-4' });

// 8. Test server event emitters
const messagePromise = new Promise((resolve) => {
  clientSocket.once('message', (msg) => {
    assert.equal(msg.id, 'm1');
    assert.equal(msg.chatHash, 'hash-1');
    resolve();
  });
});
emitMessage({ id: 'm1', chatHash: 'hash-1', from: '12345', body: 'Test', ts: Date.now() });
await messagePromise;

const pendingPromise = new Promise((resolve) => {
  clientSocket.once('pending', (p) => {
    assert.equal(p.id, 'p1');
    resolve();
  });
});
emitPending({ id: 'p1', from: 'unknown', body: 'Help', ts: Date.now() });
await pendingPromise;

clientSocket.close();
await new Promise((resolve) => server.close(resolve));

console.log('PASS: Authenticated Socket.IO test completed successfully.');
