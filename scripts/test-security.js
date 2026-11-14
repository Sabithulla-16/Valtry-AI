import assert from 'node:assert/strict';
import { decryptJson, encryptJson, getPseudonymousId } from '../src/security/crypto-store.js';

const sample = { user: 'private-user-identifier', messages: [{ role: 'user', content: 'This is private conversation text.' }] };
const encrypted = encryptJson(sample);
const serialized = JSON.stringify(encrypted);

assert.equal(encrypted.algorithm, 'AES-256-GCM');
assert.ok(!serialized.includes(sample.user));
assert.ok(!serialized.includes(sample.messages[0].content));
assert.deepEqual(decryptJson(encrypted), sample);

const first = getPseudonymousId('chat', '15551234567@s.whatsapp.net');
const same = getPseudonymousId('chat', '15551234567@s.whatsapp.net');
const different = getPseudonymousId('chat', '15557654321@s.whatsapp.net');
assert.equal(first, same);
assert.notEqual(first, different);
assert.ok(!first.includes('15551234567'));
assert.throws(() => decryptJson({ ...encrypted, ciphertext: 'AA==' }));

console.log('Security test passed: encryption, tamper detection, HMAC identifiers.');
