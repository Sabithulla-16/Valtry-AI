import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { decryptJson, encryptJson, getConversationStorageId } from './security/crypto-store.js';
import { execute, queryOne } from './database/database.js';
import { getHashedChatId } from './message-filter.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'conversations.enc');
const LEGACY_STORE_FILE = path.join(DATA_DIR, 'conversations.json');

let state;
let loadPromise;
let writeQueue = Promise.resolve();
let writeSequence = 0;

export function sanitizeMemoryContent(value) {
  return String(value ?? '').replace(
    /data:image\/(?:jpeg|jpg|png|webp|gif|bmp|tiff);base64,[A-Za-z0-9+/=\r\n]+/gi,
    '[image data omitted from conversation memory]'
  );
}

function cleanMessages(messages) {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
    .map(({ role, content }) => ({ role, content: sanitizeMemoryContent(content) }));
}

function normalizeState(parsed, migrateIds) {
  const source = parsed?.conversations && typeof parsed.conversations === 'object' ? parsed.conversations : {};
  const conversations = {};
  for (const [id, value] of Object.entries(source)) {
    if (!value || typeof value !== 'object') continue;
    const storageId = migrateIds ? getConversationStorageId(id) : id;
    conversations[storageId] = {
      updatedAt: value.updatedAt || new Date(0).toISOString(),
      messages: cleanMessages(value.messages)
    };
  }
  return { version: 2, conversations };
}

async function writeEncryptedSnapshot(snapshot) {
  await mkdir(DATA_DIR, { recursive: true });
  const tempFile = `${STORE_FILE}.${process.pid}.${++writeSequence}.tmp`;
  await writeFile(tempFile, JSON.stringify(encryptJson(snapshot)), { encoding: 'utf8', mode: 0o600 });
  await rename(tempFile, STORE_FILE);
}

async function removeLegacyPlaintext() {
  try {
    await unlink(LEGACY_STORE_FILE);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      throw new Error('Encrypted copy was created, but legacy plaintext conversations.json could not be removed. Stop the app and remove that file before continuing.');
    }
  }
}

async function ensureLoaded() {
  if (state) return state;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    await mkdir(DATA_DIR, { recursive: true });

    try {
      const raw = await readFile(STORE_FILE, 'utf8');
      state = normalizeState(decryptJson(JSON.parse(raw)), false);
      await removeLegacyPlaintext();
      return state;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    try {
      const legacyRaw = await readFile(LEGACY_STORE_FILE, 'utf8');
      state = normalizeState(JSON.parse(legacyRaw), true);
      await writeEncryptedSnapshot(state);
      await removeLegacyPlaintext();
      console.warn('[Security] Legacy conversation history migrated to encrypted storage.');
      return state;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        state = undefined;
        throw new Error(`Could not safely migrate conversation memory: ${error.message}`);
      }
    }

    state = { version: 2, conversations: {} };
    await writeEncryptedSnapshot(state);
    return state;
  })();

  try {
    return await loadPromise;
  } catch (error) {
    loadPromise = undefined;
    throw error;
  }
}

export async function initializeMemoryStore() {
  await ensureLoaded();
  return { encrypted: true, algorithm: 'AES-256-GCM', identifier: 'HMAC-SHA-256' };
}

async function persist() {
  await ensureLoaded();
  const operation = writeQueue.catch(() => {}).then(() => writeEncryptedSnapshot(state));
  writeQueue = operation;
  return operation;
}

function validateConversationId(conversationId) {
  const id = String(conversationId || '').trim();
  if (!id || id.length > 180) throw new Error('conversationId must contain between 1 and 180 characters');
  return id;
}

export async function getConversationHistory(conversationId) {
  const storageId = getConversationStorageId(validateConversationId(conversationId));
  const current = await ensureLoaded();
  const messages = current.conversations[storageId]?.messages || [];
  return messages.slice(-config.maxHistoryMessages).map((item) => ({ ...item }));
}

function updateConversationMetadataSafe(conversationId, storageId, messageCount, updatedAt) {
  try {
    const rawId = String(conversationId || '');
    let contactId = null;
    if (rawId.startsWith('whatsapp:')) {
      const jid = rawId.replace(/^whatsapp:/, '');
      contactId = getHashedChatId(jid);
    }
    // Use storageId for privacy-safe conversation identity; never persist raw phone JIDs in plaintext
    const safeConvId = storageId;
    execute(`
      INSERT INTO conversations_metadata 
      (conversation_id, storage_id, contact_id, message_count, last_message_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(conversation_id) DO UPDATE SET
        storage_id = excluded.storage_id,
        contact_id = excluded.contact_id,
        message_count = excluded.message_count,
        last_message_at = excluded.last_message_at,
        updated_at = excluded.updated_at
    `, [safeConvId, storageId, contactId, messageCount, updatedAt, updatedAt, updatedAt]);
  } catch {
    // Database may not be initialized yet in early unit tests
  }
}

export async function appendExchange(conversationId, userText, assistantText) {
  const cleanId = validateConversationId(conversationId);
  const storageId = getConversationStorageId(cleanId);
  const current = await ensureLoaded();
  const conversation = current.conversations[storageId] || { updatedAt: new Date().toISOString(), messages: [] };
  conversation.messages.push(
    { role: 'user', content: sanitizeMemoryContent(userText) },
    { role: 'assistant', content: sanitizeMemoryContent(assistantText) }
  );
  conversation.messages = conversation.messages.slice(-config.maxHistoryMessages);
  conversation.updatedAt = new Date().toISOString();
  current.conversations[storageId] = conversation;
  await persist();
  updateConversationMetadataSafe(cleanId, storageId, conversation.messages.length, conversation.updatedAt);
  return conversation.messages.map((item) => ({ ...item }));
}

export async function clearConversation(conversationId) {
  const cleanId = validateConversationId(conversationId);
  const storageId = getConversationStorageId(cleanId);
  const current = await ensureLoaded();
  delete current.conversations[storageId];
  await persist();
  try {
    execute('UPDATE conversations_metadata SET message_count = 0, last_message_at = ? WHERE conversation_id = ? OR storage_id = ?', [new Date().toISOString(), cleanId, storageId]);
  } catch {
    // ignore if db not initialized
  }
}

export async function deleteConversation(conversationId) {
  const cleanId = validateConversationId(conversationId);
  const storageId = getConversationStorageId(cleanId);
  const current = await ensureLoaded();
  delete current.conversations[storageId];
  await persist();
  try {
    execute('DELETE FROM conversations_metadata WHERE conversation_id = ? OR storage_id = ?', [cleanId, storageId]);
  } catch {
    // ignore if db not initialized
  }
}

export async function getAllStoredConversations() {
  const current = await ensureLoaded();
  const list = [];
  for (const [storageId, item] of Object.entries(current.conversations)) {
    const lastMsg = item.messages[item.messages.length - 1];
    list.push({
      storageId,
      updatedAt: item.updatedAt,
      messageCount: item.messages.length,
      lastMessagePreview: lastMsg ? lastMsg.content.slice(0, 100) : null
    });
  }
  return list;
}

export async function getConversationMessagesByStorageId(storageId) {
  const current = await ensureLoaded();
  const conv = current.conversations[storageId];
  if (!conv) return null;
  return {
    storageId,
    updatedAt: conv.updatedAt,
    messages: conv.messages.map((m) => ({ ...m }))
  };
}

export async function getMemoryStats() {
  const current = await ensureLoaded();
  const conversations = Object.values(current.conversations);
  return {
    conversationCount: conversations.length,
    storedMessageCount: conversations.reduce((n, item) => n + item.messages.length, 0),
    maxMessagesPerConversation: config.maxHistoryMessages,
    storageEncryption: 'AES-256-GCM',
    identifierProtection: 'HMAC-SHA-256'
  };
}
