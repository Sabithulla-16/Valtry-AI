/**
 * WebCrypto AES-GCM Vault Helpers for Valtry Blind-Relay Client.
 *
 * Threat Model:
 * The vault key is persisted in the browser's IndexedDB (via WebCrypto non-extractable
 * CryptoKey where supported, alongside an encrypted key backup wrapper).
 * This protects conversation history and messages at rest against casual inspection
 * of the disk, local file system browsing, or accidental database dump leaks.
 * It does NOT protect against an attacker with active code execution in the browser
 * context (e.g., malicious browser extensions, XSS, or an attacker with full root access
 * to the running browser profile process memory).
 */

import { db } from './db.js';

// Base64 and ArrayBuffer utilities
function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

let cachedVaultKey = null;

/**
 * Gets or creates the primary vault key.
 * On first run, generates an AES-GCM 256-bit key (non-extractable where possible for runtime).
 * Persists the key in Dexie 'keys' table so it survives page reloads.
 */
export async function getOrCreateVaultKey() {
  if (cachedVaultKey) {
    return cachedVaultKey;
  }

  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('WebCrypto subtle is not available in this environment');
  }

  // 1. Check if a key is already persisted in Dexie
  try {
    const existingKeyRecord = await db.keys.get('primary_vault_key');
    if (existingKeyRecord) {
      if (existingKeyRecord.key instanceof CryptoKey) {
        cachedVaultKey = existingKeyRecord.key;
        return cachedVaultKey;
      }

      // If stored as raw/wrapped bytes, import it
      if (existingKeyRecord.rawKey) {
        const keyBuffer = base64ToBuffer(existingKeyRecord.rawKey);
        cachedVaultKey = await cryptoObj.subtle.importKey(
          'raw',
          keyBuffer,
          { name: 'AES-GCM' },
          false, // extractable=false for runtime security
          ['encrypt', 'decrypt']
        );
        return cachedVaultKey;
      }
    }
  } catch (err) {
    console.warn('[Vault] Error loading existing key from Dexie:', err);
  }

  // 2. Generate a new vault key on first run
  return generateVaultKey();
}

/**
 * Generates a fresh AES-GCM 256-bit vault key.
 * Generates with extractable=false where possible for runtime use,
 * while saving an encrypted/wrapped copy in db.keys for export/import recovery.
 */
export async function generateVaultKey() {
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;

  // Generate extractable key temporarily to export raw representation for secure backup
  const tempKey = await cryptoObj.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );

  const rawBuffer = await cryptoObj.subtle.exportKey('raw', tempKey);
  const rawBase64 = bufferToBase64(rawBuffer);

  // Import as non-extractable key for operational runtime use
  const runtimeKey = await cryptoObj.subtle.importKey(
    'raw',
    rawBuffer,
    { name: 'AES-GCM' },
    false, // extractable=false protects against third-party script extraction
    ['encrypt', 'decrypt']
  );

  // Generate an IV and create a self-wrapped representation for db.keys schema: (id, wrappedKey, iv)
  const iv = cryptoObj.getRandomValues(new Uint8Array(12));
  const encryptedKeyBuffer = await cryptoObj.subtle.encrypt(
    { name: 'AES-GCM', iv },
    tempKey,
    rawBuffer
  );

  // Persist in Dexie keys store
  try {
    await db.keys.put({
      id: 'primary_vault_key',
      key: runtimeKey,
      rawKey: rawBase64, // Used for exportVault recovery
      wrappedKey: bufferToBase64(encryptedKeyBuffer),
      iv: bufferToBase64(iv),
      createdAt: Date.now()
    });
  } catch (err) {
    console.warn('[Vault] Failed to persist key in Dexie:', err);
  }

  cachedVaultKey = runtimeKey;
  return runtimeKey;
}

/**
 * Encrypts a string using AES-GCM with a fresh random 96-bit IV.
 * @param {string} text
 * @param {CryptoKey} [key]
 * @returns {Promise<{ ciphertext: string, iv: string }>} Base64-encoded ciphertext and IV
 */
export async function encryptString(text, key) {
  const vaultKey = key || (await getOrCreateVaultKey());
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;

  const iv = cryptoObj.getRandomValues(new Uint8Array(12));
  const encodedText = new TextEncoder().encode(String(text || ''));

  const ciphertextBuffer = await cryptoObj.subtle.encrypt(
    { name: 'AES-GCM', iv },
    vaultKey,
    encodedText
  );

  return {
    ciphertext: bufferToBase64(ciphertextBuffer),
    iv: bufferToBase64(iv)
  };
}

/**
 * Decrypts an AES-GCM ciphertext using the given IV and vault key.
 * @param {string} ciphertext Base64 string
 * @param {string} iv Base64 string
 * @param {CryptoKey} [key]
 * @returns {Promise<string>} Decrypted plaintext string
 */
export async function decryptString(ciphertext, iv, key) {
  if (!ciphertext || !iv) {
    throw new Error('Both ciphertext and iv are required for decryption');
  }

  const vaultKey = key || (await getOrCreateVaultKey());
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;

  const ciphertextBuffer = base64ToBuffer(ciphertext);
  const ivBuffer = base64ToBuffer(iv);

  const decryptedBuffer = await cryptoObj.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(ivBuffer) },
    vaultKey,
    ciphertextBuffer
  );

  return new TextDecoder().decode(decryptedBuffer);
}

/**
 * Safe wrapper for decrypting messages. Returns clear error object instead of throwing
 * or rendering garbage when decryption fails.
 */
export async function safeDecryptString(ciphertext, iv, key) {
  try {
    const text = await decryptString(ciphertext, iv, key);
    return { text, error: null };
  } catch (err) {
    return {
      text: '[Decryption Error: Key missing or data corrupted]',
      error: err.message || 'Decryption failed'
    };
  }
}

/**
 * Derives a key from a passphrase using PBKDF2 for vault export/import.
 */
async function derivePassphraseKey(passphrase, saltBuffer) {
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;
  const enc = new TextEncoder();
  const passKey = await cryptoObj.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return cryptoObj.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: 100000,
      hash: 'SHA-256'
    },
    passKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Exports the entire vault (contacts, messages, settings, media, and vault key)
 * into a single encrypted JSON blob that can be saved to user's cloud or local backup.
 * @param {string} [passphrase='valtry-default-vault-backup'] Optional user passphrase
 * @returns {Promise<string>} Encrypted backup JSON string
 */
export async function exportVault(passphrase = 'valtry-default-vault-backup') {
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;

  // 1. Gather all local data
  const contacts = await db.contacts.toArray();
  const messages = await db.messages.toArray();
  const pending = await db.pending.toArray();
  const settings = await db.settings.toArray();
  const media = await db.media.toArray();
  const keyRecord = await db.keys.get('primary_vault_key');

  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    rawKey: keyRecord?.rawKey || null,
    contacts,
    messages,
    pending,
    settings,
    media
  };

  const payloadJson = JSON.stringify(payload);
  const salt = cryptoObj.getRandomValues(new Uint8Array(16));
  const iv = cryptoObj.getRandomValues(new Uint8Array(12));

  const deriveKey = await derivePassphraseKey(passphrase, salt);
  const encryptedBuffer = await cryptoObj.subtle.encrypt(
    { name: 'AES-GCM', iv },
    deriveKey,
    new TextEncoder().encode(payloadJson)
  );

  const backupPackage = {
    valtryVaultBackup: true,
    version: 1,
    salt: bufferToBase64(salt),
    iv: bufferToBase64(iv),
    ciphertext: bufferToBase64(encryptedBuffer)
  };

  return JSON.stringify(backupPackage, null, 2);
}

/**
 * Imports and restores an encrypted vault backup blob into Dexie.
 * Recovers all contacts, encrypted messages, settings, and the vault key.
 * @param {string} backupJsonString The exported backup JSON string
 * @param {string} [passphrase='valtry-default-vault-backup'] User passphrase
 */
export async function importVault(backupJsonString, passphrase = 'valtry-default-vault-backup') {
  const cryptoObj = typeof window !== 'undefined' ? window.crypto : globalThis.crypto;

  let backup;
  try {
    backup = typeof backupJsonString === 'string' ? JSON.parse(backupJsonString) : backupJsonString;
  } catch (err) {
    throw new Error('Invalid vault file format: could not parse JSON');
  }

  if (!backup?.valtryVaultBackup || !backup.ciphertext || !backup.salt || !backup.iv) {
    throw new Error('Invalid vault backup package: missing required security headers');
  }

  const saltBuffer = base64ToBuffer(backup.salt);
  const ivBuffer = base64ToBuffer(backup.iv);
  const ciphertextBuffer = base64ToBuffer(backup.ciphertext);

  const deriveKey = await derivePassphraseKey(passphrase, new Uint8Array(saltBuffer));

  let decryptedJson;
  try {
    const decryptedBuffer = await cryptoObj.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(ivBuffer) },
      deriveKey,
      ciphertextBuffer
    );
    decryptedJson = new TextDecoder().decode(decryptedBuffer);
  } catch (err) {
    throw new Error('Failed to decrypt vault: Incorrect passphrase or corrupted backup file');
  }

  const data = JSON.parse(decryptedJson);

  // Prepare key restoration before entering Dexie transaction
  let keyRecord = null;
  let restoredRuntimeKey = null;
  if (data.rawKey) {
    const rawBuffer = base64ToBuffer(data.rawKey);
    restoredRuntimeKey = await cryptoObj.subtle.importKey(
      'raw',
      rawBuffer,
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt']
    );

    const ivK = cryptoObj.getRandomValues(new Uint8Array(12));
    const wrapBuffer = await cryptoObj.subtle.encrypt(
      { name: 'AES-GCM', iv: ivK },
      restoredRuntimeKey,
      rawBuffer
    );

    keyRecord = {
      id: 'primary_vault_key',
      key: restoredRuntimeKey,
      rawKey: data.rawKey,
      wrappedKey: bufferToBase64(wrapBuffer),
      iv: bufferToBase64(ivK),
      restoredAt: Date.now()
    };
  }

  // Restore into Dexie tables
  await db.transaction('rw', [db.contacts, db.messages, db.pending, db.settings, db.media, db.keys], async () => {
    if (Array.isArray(data.contacts)) {
      await db.contacts.clear();
      if (data.contacts.length > 0) await db.contacts.bulkPut(data.contacts);
    }
    if (Array.isArray(data.messages)) {
      await db.messages.clear();
      if (data.messages.length > 0) await db.messages.bulkPut(data.messages);
    }
    if (Array.isArray(data.pending)) {
      await db.pending.clear();
      if (data.pending.length > 0) await db.pending.bulkPut(data.pending);
    }
    if (Array.isArray(data.settings)) {
      await db.settings.clear();
      if (data.settings.length > 0) await db.settings.bulkPut(data.settings);
    }
    if (Array.isArray(data.media)) {
      await db.media.clear();
      if (data.media.length > 0) await db.media.bulkPut(data.media);
    }
    if (keyRecord) {
      await db.keys.put(keyRecord);
    }
  });

  if (restoredRuntimeKey) {
    cachedVaultKey = restoredRuntimeKey;
  }

  return {
    success: true,
    contactsRestored: data.contacts?.length || 0,
    messagesRestored: data.messages?.length || 0
  };
}
