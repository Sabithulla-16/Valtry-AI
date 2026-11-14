import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const AAD = Buffer.from('valtry-whatsapp-ai:conversation-memory:v1', 'utf8');
let cachedKeys;

function ensureSecurityKeys() {
  if (config.memoryEncryptionKey && config.memoryIdentityHmacKey) {
    return;
  }

  const keysPath = path.resolve(process.cwd(), 'data', 'security-keys.json');
  try {
    const raw = readFileSync(keysPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed.encryptionKey && parsed.identityKey) {
      if (!config.memoryEncryptionKey) config.memoryEncryptionKey = parsed.encryptionKey;
      if (!config.memoryIdentityHmacKey) config.memoryIdentityHmacKey = parsed.identityKey;
      return;
    }
    throw new Error('Corrupted security-keys.json: missing encryptionKey or identityKey');
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw new Error(`Failed to load existing security keys from ${keysPath}: ${err.message}`);
    }
    // File does not exist: generate fresh keys below
  }

  const encryptionKey = randomBytes(32).toString('base64');
  let identityKey = randomBytes(32).toString('base64');
  while (identityKey === encryptionKey) {
    identityKey = randomBytes(32).toString('base64');
  }

  try {
    mkdirSync(path.dirname(keysPath), { recursive: true });
    writeFileSync(keysPath, JSON.stringify({
      encryptionKey,
      identityKey,
      generatedAt: new Date().toISOString()
    }, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    throw new Error(`Failed to persist cryptographic security keys to ${keysPath}: ${err.message}`);
  }

  if (!config.memoryEncryptionKey) config.memoryEncryptionKey = encryptionKey;
  if (!config.memoryIdentityHmacKey) config.memoryIdentityHmacKey = identityKey;
  console.log('[Security] Auto-generated local 256-bit cryptographic keys in data/security-keys.json.');
}

function readKey(value, name) {
  const encoded = String(value || '').trim();
  if (!encoded) throw new Error(`Missing required security setting: ${name}. Run: node scripts/init-security-keys.js`);
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32 || key.toString('base64') !== encoded) {
    throw new Error(`${name} must be a canonical Base64-encoded 32-byte key.`);
  }
  return key;
}

function getKeys() {
  if (cachedKeys) return cachedKeys;
  ensureSecurityKeys();
  const encryptionKey = readKey(config.memoryEncryptionKey, 'MEMORY_ENCRYPTION_KEY');
  const identityKey = readKey(config.memoryIdentityHmacKey, 'MEMORY_ID_HMAC_KEY');
  if (timingSafeEqual(encryptionKey, identityKey)) {
    throw new Error('Memory encryption and identity HMAC keys must be different.');
  }
  cachedKeys = { encryptionKey, identityKey };
  return cachedKeys;
}

export function assertSecurityKeys() {
  getKeys();
  return true;
}

export function getPseudonymousId(namespace, value) {
  const { identityKey } = getKeys();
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

export function encryptJson(value) {
  const { encryptionKey } = getKeys();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
  cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return {
    format: 'valtry-encrypted-store',
    version: 1,
    algorithm: 'AES-256-GCM',
    key_id: 'memory-v1',
    iv: iv.toString('base64'),
    auth_tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64')
  };
}

export function decryptJson(envelope) {
  const { encryptionKey } = getKeys();
  if (!envelope || envelope.format !== 'valtry-encrypted-store' ||
      envelope.version !== 1 || envelope.algorithm !== 'AES-256-GCM' ||
      envelope.key_id !== 'memory-v1') {
    throw new Error('Conversation store has an unsupported encrypted format.');
  }
  const iv = Buffer.from(String(envelope.iv || ''), 'base64');
  const authTag = Buffer.from(String(envelope.auth_tag || ''), 'base64');
  const ciphertext = Buffer.from(String(envelope.ciphertext || ''), 'base64');
  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Conversation store is incomplete or corrupted.');
  }
  try {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey, iv);
    decipher.setAAD(AAD);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(plaintext);
  } catch {
    throw new Error('Could not authenticate/decrypt conversation storage. Check configured keys; stored data was not modified.');
  }
}

export function deriveKey(purpose, length = 32) {
  const { encryptionKey } = getKeys();
  const info = Buffer.from(`valtry:derived:${String(purpose || 'generic')}:v1`, 'utf8');
  return Buffer.from(hkdfSync('sha256', encryptionKey, '', info, length));
}

export function encryptDatabasePayload(purpose, value) {
  const derivedKey = deriveKey(purpose);
  const iv = randomBytes(12);
  const aad = Buffer.from(`valtry:db:${String(purpose || 'payload')}:v1`, 'utf8');
  const cipher = createCipheriv('aes-256-gcm', derivedKey, iv);
  cipher.setAAD(aad);
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    format: 'valtry-db-encrypted',
    version: 1,
    purpose: String(purpose),
    algorithm: 'AES-256-GCM',
    iv: iv.toString('base64'),
    auth_tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64')
  };
}

export function decryptDatabasePayload(purpose, envelope) {
  if (!envelope || envelope.format !== 'valtry-db-encrypted' || envelope.version !== 1 || envelope.algorithm !== 'AES-256-GCM') {
    throw new Error('Unsupported encrypted database payload format.');
  }
  if (envelope.purpose !== String(purpose)) {
    throw new Error(`Encrypted payload purpose mismatch: expected ${purpose}, got ${envelope.purpose}`);
  }
  const derivedKey = deriveKey(purpose);
  const iv = Buffer.from(String(envelope.iv || ''), 'base64');
  const authTag = Buffer.from(String(envelope.auth_tag || ''), 'base64');
  const ciphertext = Buffer.from(String(envelope.ciphertext || ''), 'base64');
  if (iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
    throw new Error('Encrypted payload is malformed or truncated.');
  }
  const aad = Buffer.from(`valtry:db:${String(purpose || 'payload')}:v1`, 'utf8');
  const decipher = createDecipheriv('aes-256-gcm', derivedKey, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext);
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
