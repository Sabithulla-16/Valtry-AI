import assert from 'node:assert/strict';
import {
  getHashedChatId,
  isAllowedChat,
  normalizeJid,
  shouldProcessWhatsAppUpsert
} from '../src/message-filter.js';

assert.equal(normalizeJid('12345:9@LID'), '12345@lid');
const expectedHash = getHashedChatId('123456@lid');
assert.match(expectedHash, /^chat_[a-f0-9]{64}$/);
assert.equal(isAllowedChat(['unmatched@lid', '123456:9@lid'], new Set(['123456@lid'])), true);
assert.equal(isAllowedChat('999999@lid', new Set(['123456@lid'])), false);
assert.equal(isAllowedChat('123456:9@lid', new Set([expectedHash]), true), true);
assert.equal(isAllowedChat('999999@lid', new Set([expectedHash]), true), false);

const now = Date.now();
const incoming = {
  key: { fromMe: false, remoteJid: '123456@lid', remoteJidAlt: '123456:9@lid' },
  messageTimestamp: Math.floor(now / 1000)
};

assert.equal(shouldProcessWhatsAppUpsert({ type: 'notify', message: incoming }), true);
assert.equal(shouldProcessWhatsAppUpsert({
  type: 'notify',
  message: { ...incoming, key: { ...incoming.key, fromMe: true } }
}), false, 'messages authored by the linked account must never be processed');

assert.equal(shouldProcessWhatsAppUpsert({
  type: 'append',
  message: incoming,
  connectedAtMs: now - 5000,
  allowedChatIds: new Set([expectedHash]),
  allowedChatIdsAreHashed: true
}), true, 'hashed allowlist IDs must match incoming sender identifiers');

assert.equal(shouldProcessWhatsAppUpsert({
  type: 'append',
  message: incoming,
  connectedAtMs: now - 5000,
  allowedChatIds: new Set(['999999@lid'])
}), false);

assert.equal(shouldProcessWhatsAppUpsert({
  type: 'append',
  message: incoming,
  connectedAtMs: now - 5000,
  discoveryMode: true
}), true, 'fresh private incoming messages must be discoverable');

assert.equal(shouldProcessWhatsAppUpsert({
  type: 'append',
  message: { ...incoming, key: { ...incoming.key, remoteJid: '123@g.us' } },
  connectedAtMs: now - 5000,
  discoveryMode: true
}), false, 'discovery must not capture groups');

assert.equal(shouldProcessWhatsAppUpsert({
  type: 'append',
  message: { ...incoming, messageTimestamp: Math.floor((now - 240000) / 1000) },
  connectedAtMs: now
}), false, 'old synchronized history must be ignored');

assert.equal(shouldProcessWhatsAppUpsert({
  type: 'append',
  message: { ...incoming, messageTimestamp: Math.floor((now + 120000) / 1000) },
  connectedAtMs: now
}), false, 'future timestamps must be ignored');

assert.equal(shouldProcessWhatsAppUpsert({
  type: 'append',
  message: incoming,
  connectedAtMs: 0
}), false, 'append events require a connected-session timestamp');

console.log('Incoming-only WhatsApp event and pseudonymous allowlist tests passed.');
