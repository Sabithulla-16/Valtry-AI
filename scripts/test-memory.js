import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { appendExchange, clearConversation, getConversationHistory } from '../src/memory-store.js';
import { decryptJson, getConversationStorageId } from '../src/security/crypto-store.js';

const firstId = `memory-test:${randomUUID()}`;
const secondId = `memory-test:${randomUUID()}`;

try {
  await Promise.all([
    appendExchange(firstId, 'My favourite colour is blue.', 'Got it.'),
    appendExchange(secondId, 'I study electronics.', 'Nice!')
  ]);

  const firstHistory = await getConversationHistory(firstId);
  const secondHistory = await getConversationHistory(secondId);
  assert.equal(firstHistory.length, 2);
  assert.equal(firstHistory[0].content, 'My favourite colour is blue.');
  assert.equal(secondHistory.length, 2);
  assert.equal(secondHistory[0].content, 'I study electronics.');

  const fileUrl = new URL('../data/conversations.enc', import.meta.url);
  const envelope = JSON.parse(await readFile(fileUrl, 'utf8'));
  const persisted = decryptJson(envelope);
  const firstStorageId = getConversationStorageId(firstId);
  const secondStorageId = getConversationStorageId(secondId);

  assert.ok(persisted.conversations[firstStorageId]);
  assert.ok(persisted.conversations[secondStorageId]);
  assert.ok(!JSON.stringify(envelope).includes(firstId));
  assert.ok(!JSON.stringify(envelope).includes('My favourite colour is blue.'));

  await clearConversation(firstId);
  assert.equal((await getConversationHistory(firstId)).length, 0);
  assert.equal((await getConversationHistory(secondId)).length, 2);

  console.log('PASS: per-conversation memory is retrievable after decryption');
  console.log('PASS: persisted file contains ciphertext, not readable messages or original IDs');
  console.log('PASS: concurrent writes preserve both conversations');
  console.log('PASS: reset clears only the selected conversation');
} finally {
  await clearConversation(firstId);
  await clearConversation(secondId);
}
