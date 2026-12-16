process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { io as Client } from 'socket.io-client';
import { setupAdmin, login, getOrCreateSetupSecret, resetAuthState } from '../src/services/auth-service.js';
import { initializeSocketServer } from '../src/realtime/socket-server.js';
import {
  computeChatHash,
  applyHandshake,
  isWhitelisted,
  getJidByChatHash,
  resetFirewallForTesting
} from '../src/services/firewall-service.js';

console.log('Testing Server Restart & Client Handshake Re-population Flow...');
resetAuthState();

// Ensure admin exists for socket auth
const secret = await getOrCreateSetupSecret();
await setupAdmin({
  username: 'restart-admin',
  password: 'RestartPassword123!',
  setupSecret: secret
});
const loginRes = login({ username: 'restart-admin', password: 'RestartPassword123!' });
const validToken = loginRes.accessToken;

// Setup server
const app = express();
const server = http.createServer(app);
initializeSocketServer(server, ['*']);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const serverUrl = `http://127.0.0.1:${port}`;

// 1. Fresh Server Start: RAM is clean
resetFirewallForTesting();
const testJid = '919876543210@s.whatsapp.net';
const testChatHash = computeChatHash(testJid);

console.log('Step 1: Fresh server start - verifying empty RAM');
assert.equal(isWhitelisted(testChatHash), false, 'Must not be whitelisted initially');
assert.equal(getJidByChatHash(testChatHash), null, 'Reverse map must be empty initially');

// 2. Client connects and performs handshake with saved Dexie state
console.log('Step 2: Client connects and sends handshake from client-side persistent storage');
const clientSocket = Client(serverUrl, {
  auth: { token: validToken },
  transports: ['websocket'],
  reconnection: false
});

await new Promise((resolve, reject) => {
  clientSocket.on('connect', resolve);
  clientSocket.on('connect_error', reject);
});

const statusReceived = new Promise((resolve) => {
  clientSocket.once('status', resolve);
});

clientSocket.emit('handshake', {
  whitelistHashes: [testChatHash],
  blockHashes: [],
  contacts: [{ chatHash: testChatHash, jid: testJid }],
  settings: { dryRun: true, model: 'llama-3.3-70b-versatile' }
});

const status = await statusReceived;
assert.ok(status, 'Must receive status after handshake');

// 3. Verify server in-RAM state restored from client handshake
console.log('Step 3: Verifying server in-RAM whitelist and reverse map restored');
assert.equal(isWhitelisted(testChatHash), true, 'Sender hash must now be whitelisted in RAM');
assert.equal(getJidByChatHash(testChatHash), testJid, 'Reverse map must resolve to original JID');

// 4. Simulate server restart: RAM wiped
console.log('Step 4: Simulating server restart - wiping RAM state');
resetFirewallForTesting();
assert.equal(isWhitelisted(testChatHash), false, 'RAM wiped after restart');
assert.equal(getJidByChatHash(testChatHash), null, 'Reverse map wiped after restart');

// 5. Client reconnects and re-emits handshake
console.log('Step 5: Client reconnect re-emits handshake');
const reconnectStatus = new Promise((resolve) => {
  clientSocket.once('status', resolve);
});

clientSocket.emit('handshake', {
  whitelistHashes: [testChatHash],
  blockHashes: [],
  contacts: [{ chatHash: testChatHash, jid: testJid }],
  settings: { dryRun: true, model: 'llama-3.3-70b-versatile' }
});

await reconnectStatus;

assert.equal(isWhitelisted(testChatHash), true, 'Sender hash restored to RAM whitelist after reconnect handshake');
assert.equal(getJidByChatHash(testChatHash), testJid, 'Reverse map restored to RAM after reconnect handshake');

// Cleanup
clientSocket.close();
await new Promise((resolve) => server.close(resolve));

console.log('PASS: Manual restart test verified successfully! Server RAM survives restarts via client handshakes.');
