import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { io as Client } from 'socket.io-client';
import { initializeDatabase, closeDatabase } from '../src/database/database.js';
import { setupAdmin, login, getOrCreateSetupSecret } from '../src/services/auth-service.js';
import { initializeSocketServer } from '../src/realtime/socket-server.js';
import { emitSocketEvent } from '../src/realtime/socket-events.js';

console.log('Testing Authenticated Socket.IO Integration...');

closeDatabase();
await initializeDatabase(':memory:');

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
  clientSocket.on('connect', () => {
    resolve();
  });
  clientSocket.on('connect_error', reject);
});

// 4. Test system.ping -> system.pong
const pongReceived = new Promise((resolve) => {
  clientSocket.on('system.pong', (data) => {
    assert.ok(data.timestamp > 0);
    resolve();
  });
});
clientSocket.emit('system.ping');
await pongReceived;

// 5. Test subscription and event broadcasting
clientSocket.emit('whatsapp.subscribe');
clientSocket.emit('dashboard.subscribe');
clientSocket.emit('contacts.subscribe');

const eventReceived = new Promise((resolve) => {
  clientSocket.on('whatsapp.status', (payload) => {
    assert.equal(payload.data.status, 'CONNECTED');
    resolve();
  });
});

emitSocketEvent('whatsapp.status', { status: 'CONNECTED' });
await eventReceived;

clientSocket.close();
await new Promise((resolve) => server.close(resolve));
closeDatabase();

console.log('PASS: Authenticated Socket.IO test completed successfully.');
