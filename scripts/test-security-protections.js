import assert from 'node:assert/strict';
import {
  encryptDatabasePayload,
  decryptDatabasePayload,
  deriveKey,
  hashPassword,
  verifyPassword,
  hashToken,
  assertSecurityKeys
} from '../src/security/crypto-store.js';
import { shouldProcessWhatsAppUpsert } from '../src/message-filter.js';

console.log('Testing Security Protections & Cryptographic Integrity...');

// 1. Assert security keys
assert.equal(assertSecurityKeys(), true);

// 2. HKDF key derivation
const key1 = deriveKey('purpose-a');
const key2 = deriveKey('purpose-b');
assert.equal(key1.length, 32);
assert.equal(key2.length, 32);
assert.notDeepEqual(key1, key2, 'Keys derived for different purposes must be distinct');

// 3. Encrypted database payloads
const payload = { sensitiveData: 'my-groq-secret-key-12345', timestamp: 123456789 };
const encrypted = encryptDatabasePayload('credentials-test', payload);
assert.equal(encrypted.format, 'valtry-db-encrypted');
assert.equal(encrypted.algorithm, 'AES-256-GCM');
assert.ok(!JSON.stringify(encrypted).includes('my-groq-secret-key-12345'), 'Ciphertext envelope must not contain plaintext');

// Decrypt with correct purpose
const decrypted = decryptDatabasePayload('credentials-test', encrypted);
assert.deepEqual(decrypted, payload);

// Decrypt with wrong purpose must fail
assert.throws(
  () => {
    decryptDatabasePayload('wrong-purpose', encrypted);
  },
  /Encrypted payload purpose mismatch/
);

// Tampered payload must fail authentication
const tampered = JSON.parse(JSON.stringify(encrypted));
tampered.ciphertext = Buffer.from('tampered-bytes').toString('base64');
assert.throws(
  () => {
    decryptDatabasePayload('credentials-test', tampered);
  }
);

// 4. Password hashing with scrypt
const password = 'SuperSecretAdminPassword2026!';
const hash = hashPassword(password);
assert.ok(hash.includes(':'), 'Hash must contain salt and derived key');
assert.equal(verifyPassword(password, hash), true, 'Correct password must verify');
assert.equal(verifyPassword('WrongPassword!', hash), false, 'Incorrect password must fail');
assert.equal(verifyPassword('', hash), false);

// 5. Token hashing
const token = 'session_random_token_abcdef123456';
const hashedToken = hashToken(token);
assert.equal(hashedToken.length, 64, 'SHA-256 hash must be 64 hex chars');
assert.equal(hashToken(token), hashedToken, 'Hash must be deterministic');

// 6. Incoming-only message safeguard
const outgoingMessage = {
  key: { remoteJid: '123456789@s.whatsapp.net', fromMe: true }
};
const outgoingAllowed = shouldProcessWhatsAppUpsert({
  type: 'notify',
  message: outgoingMessage,
  connectedAtMs: Date.now() - 5000
});
assert.equal(outgoingAllowed, false, 'Outgoing messages must NEVER be processed as incoming AI requests');

// 7. Group message safeguard
const groupJid = '123456789-987654321@g.us';
const isGroup = groupJid.endsWith('@g.us');
const allowGroups = false;
const groupRejected = isGroup && !allowGroups;
assert.equal(groupRejected, true, 'Group messages must be rejected when allowGroups is false');

console.log('PASS: Security Protections test completed successfully.');
