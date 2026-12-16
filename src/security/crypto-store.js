import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

let ephemeralIdentityKey;

function getIdentityKey() {
  if (config.memoryIdentityHmacKey) {
    const encoded = String(config.memoryIdentityHmacKey).trim();
    const key = Buffer.from(encoded, 'base64');
    if (key.length === 32) return key;
  }
  if (!ephemeralIdentityKey) {
    ephemeralIdentityKey = randomBytes(32);
  }
  return ephemeralIdentityKey;
}

export function assertSecurityKeys() {
  getIdentityKey();
  return true;
}

export function getPseudonymousId(namespace, value) {
  const identityKey = getIdentityKey();
  const scope = String(namespace || 'id').toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const input = String(value ?? '').trim();
  if (!scope || !input) throw new Error('A namespace and identifier are required.');
  const digest = createHmac('sha256', identityKey)
    .update(`valtry:${scope}:v1:${input}`, 'utf8')
    .digest('hex');
  return `${scope}_${digest}`;
}

export function getConversationStorageId(conversationId) {
  return getPseudonymousId('conversation', conversationId);
}

export function getChatStorageId(jid) {
  return getPseudonymousId('chat', String(jid || '').trim().toLowerCase());
}

export function hashToken(token) {
  const str = String(token || '').trim();
  if (!str) throw new Error('Token is required for hashing');
  return createHash('sha256').update(str, 'utf8').digest('hex');
}

export function hashPassword(password) {
  const plain = String(password || '');
  if (plain.length < 8) {
    throw new Error('Password must be at least 8 characters long');
  }
  const salt = randomBytes(16);
  const derivedKey = scryptSync(plain, salt, 64, { N: 16384, r: 8, p: 1 });
  return `${salt.toString('hex')}:${derivedKey.toString('hex')}`;
}

export function verifyPassword(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, keyHex] = parts;
  const salt = Buffer.from(saltHex, 'hex');
  const expectedKey = Buffer.from(keyHex, 'hex');
  if (salt.length !== 16 || expectedKey.length !== 64) return false;
  const derivedKey = scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(derivedKey, expectedKey);
}
