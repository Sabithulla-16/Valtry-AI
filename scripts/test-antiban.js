import assert from 'node:assert/strict';
import {
  logActiveAntiBanModules,
  enforceReplyOnlyGuard,
  getAutoPauseStatus,
  triggerAutoPause,
  resetAutoPause,
  sendOutgoingMessage,
  collectAndEmitHealth
} from '../src/services/whatsapp-service.js';
import { applyHandshake, computeChatHash } from '../src/services/firewall-service.js';
import { initializeSocketServer } from '../src/realtime/socket-server.js';
import http from 'node:http';

console.log('Testing Baileys Anti-Ban Integration & Safeguards...');

// 1. Verify startup log listing active modules
console.log('--- Step 1: Active modules log check ---');
let logOutput = '';
const origLog = console.log;
console.log = (...args) => {
  logOutput += args.join(' ') + '\n';
  origLog(...args);
};
logActiveAntiBanModules();
console.log = origLog;

assert.ok(logOutput.includes('DeviceFingerprint'), 'DeviceFingerprint must be logged');
assert.ok(logOutput.includes('RateLimiter'), 'RateLimiter must be logged');
assert.ok(logOutput.includes('WarmUp'), 'WarmUp must be logged');
assert.ok(logOutput.includes('ReplyRatioGuard'), 'ReplyRatioGuard must be logged');
assert.ok(logOutput.includes('LegitimacySignalInjector'), 'LegitimacySignalInjector must be logged');
assert.ok(logOutput.includes('SessionHealthMonitor'), 'SessionHealthMonitor must be logged');
assert.ok(logOutput.includes('DeliveryTracker'), 'DeliveryTracker must be logged');
assert.ok(logOutput.includes('BanRecoveryOrchestrator'), 'BanRecoveryOrchestrator must be logged');
assert.ok(logOutput.includes('ReplyOnlyEnforcementGuard'), 'ReplyOnlyEnforcementGuard must be logged');
console.log('PASS: Active anti-ban modules successfully listed in startup log.');

// 2. Verify Reply-Only Guard
console.log('--- Step 2: Reply-only guard check ---');
const testJid = '919876543210@s.whatsapp.net';
const approvedHash = computeChatHash(testJid);
const strangerHash = computeChatHash('911234567890@s.whatsapp.net');

applyHandshake({
  whitelistHashes: [approvedHash],
  blockHashes: [],
  contacts: [{ chatHash: approvedHash, jid: testJid }]
});

assert.equal(enforceReplyOnlyGuard(approvedHash, false), true, 'Approved contact must pass reply-only guard');
assert.equal(enforceReplyOnlyGuard(strangerHash, false), false, 'Stranger contact must be rejected by reply-only guard');
assert.equal(enforceReplyOnlyGuard(strangerHash, true), true, 'Self-chat must pass reply-only guard');
console.log('PASS: Reply-only guard strictly verified.');

// 3. Verify Auto-Pause on Low Delivery Rate or Critical Health
console.log('--- Step 3: Simulated low delivery rate auto-pause check ---');
resetAutoPause();
assert.equal(getAutoPauseStatus().isAutoPaused, false);

// Setup socket server to capture error emit
const server = http.createServer();
initializeSocketServer(server, ['*']);

triggerAutoPause('Low delivery rate (42.0%) indicates potential message dropping or soft ban');

const pauseStatus = getAutoPauseStatus();
assert.equal(pauseStatus.isAutoPaused, true);
assert.ok(pauseStatus.reason.includes('Low delivery rate'));

// Outbound send must be rejected when auto-paused
await assert.rejects(
  async () => {
    await sendOutgoingMessage(testJid, 'Hello?');
  },
  (err) => {
    assert.ok(err.message.includes('auto-paused'));
    return true;
  },
  'sendOutgoingMessage must throw error when auto-paused'
);
console.log('PASS: Simulated low delivery rate successfully triggers auto-pause and blocks outbound sends.');

// 4. Verify Health Metrics Emitter
console.log('--- Step 4: Health metrics collection check ---');
collectAndEmitHealth();
console.log('PASS: collectAndEmitHealth executed cleanly.');

resetAutoPause();
console.log('ALL ANTI-BAN INTEGRATION TESTS PASSED SUCCESSFULLY!');
