import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { db } from '../frontend/src/db.js';
import {
  generateVaultKey,
  getOrCreateVaultKey,
  encryptString,
  decryptString,
  safeDecryptString,
  exportVault,
  importVault
} from '../frontend/src/vault.js';

console.log('Testing Client Vault (WebCrypto AES-GCM + Dexie)...');

// 1. Generate vault key
const key = await getOrCreateVaultKey();
assert.ok(key, 'Vault key must be generated or loaded');

// 2. Encryption test
const secretMessage = 'Secret bank PIN: 4829! Do not disclose.';
const encrypted = await encryptString(secretMessage, key);

assert.ok(encrypted.ciphertext, 'Ciphertext must be present');
assert.ok(encrypted.iv, 'IV must be present');
assert.ok(!encrypted.ciphertext.includes(secretMessage), 'Ciphertext must NOT contain plaintext');
console.log('PASS: WebCrypto AES-GCM encryption produces non-plaintext ciphertext');

// 3. Decryption test
const decrypted = await decryptString(encrypted.ciphertext, encrypted.iv, key);
assert.equal(decrypted, secretMessage, 'Decrypted text must match original secret message');
console.log('PASS: WebCrypto AES-GCM decryption recovers exact plaintext');

// 4. Safe Decryption error handling test
const tamperedCiphertext = encrypted.ciphertext.slice(0, -4) + 'AAAA';
const safeResult = await safeDecryptString(tamperedCiphertext, encrypted.iv, key);
assert.ok(safeResult.error, 'Tampered ciphertext must produce an error');
assert.ok(safeResult.text.includes('Decryption Error'), 'Error fallback text must be returned');
console.log('PASS: Corrupted ciphertext safely handled with clear error indicator');

// 5. IndexedDB ciphertext verification (devTools check simulation)
const testChatHash = 'hash-abc-123';
await db.messages.put({
  id: 'msg-001',
  chatHash: testChatHash,
  role: 'user',
  ciphertext: encrypted.ciphertext,
  iv: encrypted.iv,
  ts: 1000
});

const storedRecord = await db.messages.get('msg-001');
assert.ok(storedRecord, 'Record must exist in IndexedDB');
assert.equal(storedRecord.ciphertext, encrypted.ciphertext);
assert.equal(storedRecord.body, undefined, 'Plaintext body property must NEVER exist in IndexedDB');
assert.equal(storedRecord.content, undefined, 'Plaintext content property must NEVER exist in IndexedDB');
console.log('PASS: IndexedDB storage contains ONLY ciphertext; no plaintext fields exist');

// 6. Context window building test
const secondMsg = 'Understood, keeping it safe.';
const secondEncrypted = await encryptString(secondMsg, key);
await db.messages.put({
  id: 'msg-002',
  chatHash: testChatHash,
  role: 'assistant',
  ciphertext: secondEncrypted.ciphertext,
  iv: secondEncrypted.iv,
  ts: 2000,
  model: 'openai/gpt-oss-120b'
});

const historyRecords = await db.messages.where('chatHash').equals(testChatHash).sortBy('ts');
const contextWindow = [];
for (const rec of historyRecords) {
  const { text, error } = await safeDecryptString(rec.ciphertext, rec.iv, key);
  assert.equal(error, null);
  contextWindow.push({ role: rec.role, content: text });
}

assert.equal(contextWindow.length, 2);
assert.equal(contextWindow[0].content, secretMessage);
assert.equal(contextWindow[1].content, secondMsg);
console.log('PASS: Client-side AI context window correctly decrypted from Dexie');

// 7. Export Vault test
await db.contacts.put({
  chatHash: testChatHash,
  jid: '919876543210@s.whatsapp.net',
  state: 'approved'
});

const backupJson = await exportVault('test-backup-password-123');
assert.ok(typeof backupJson === 'string');
const parsedBackup = JSON.parse(backupJson);
assert.equal(parsedBackup.valtryVaultBackup, true);
assert.ok(parsedBackup.ciphertext);
assert.ok(!backupJson.includes(secretMessage), 'Exported vault must be encrypted and contain no plaintext');
console.log('PASS: exportVault produces encrypted backup blob');

// 8. Clear browser / IndexedDB test (simulating new/cleared browser)
await db.messages.clear();
await db.contacts.clear();
await db.keys.clear();

const remainingMsgs = await db.messages.toArray();
assert.equal(remainingMsgs.length, 0, 'Database must be completely empty after clear');
console.log('PASS: Cleared browser simulation verified (IndexedDB empty)');

// 9. Import Vault into cleared browser test
const importResult = await importVault(backupJson, 'test-backup-password-123');
assert.equal(importResult.success, true);
assert.equal(importResult.messagesRestored, 2);
assert.equal(importResult.contactsRestored, 1);

// Verify restored data and decryption in cleared browser
const restoredContact = await db.contacts.get(testChatHash);
assert.ok(restoredContact);
assert.equal(restoredContact.jid, '919876543210@s.whatsapp.net');

const restoredMsgs = await db.messages.where('chatHash').equals(testChatHash).sortBy('ts');
assert.equal(restoredMsgs.length, 2);

const restoredKey = await getOrCreateVaultKey();
const restoredDecrypted1 = await decryptString(restoredMsgs[0].ciphertext, restoredMsgs[0].iv, restoredKey);
const restoredDecrypted2 = await decryptString(restoredMsgs[1].ciphertext, restoredMsgs[1].iv, restoredKey);

assert.equal(restoredDecrypted1, secretMessage);
assert.equal(restoredDecrypted2, secondMsg);
console.log('PASS: importVault into cleared browser restored all contacts, messages, and key successfully!');

// Clean up test DB
await db.delete();

console.log('ALL CLIENT VAULT TESTS PASSED SUCCESSFULLY!');
