import { generateReply } from './ai-client.js';
import { formatWhatsAppReply } from './response-formatter.js';
import {
  appendExchange,
  clearConversation,
  deleteConversation as deleteFromStore,
  getConversationHistory,
  getMemoryStats,
  getAllStoredConversations,
  getConversationMessagesByStorageId
} from './memory-store.js';
import { queryAll, queryOne, execute } from './database/database.js';
import { safeDecryptContactMetadata } from './services/contact-service.js';
import { getConversationStorageId } from './security/crypto-store.js';
import { recordAuditLog } from './services/audit-service.js';

const conversationQueues = new Map();

function serializeTurn(conversationId, task) {
  const previous = conversationQueues.get(conversationId) || Promise.resolve();
  const current = previous.catch(() => {}).then(task);
  conversationQueues.set(conversationId, current);

  return current.finally(() => {
    if (conversationQueues.get(conversationId) === current) {
      conversationQueues.delete(conversationId);
    }
  });
}

export function replyInConversation({ conversationId, text, image }) {
  const id = String(conversationId || '').trim();
  if (!id) throw new Error('conversationId is required');

  return serializeTurn(id, async () => {
    const history = await getConversationHistory(id);
    // The router receives the image only for this turn; memory stores only a marker.
    const routed = await generateReply({ text, image, history });
    const reply = formatWhatsAppReply(routed.reply);

    const memoryText = image
      ? `${String(text || 'Please analyze the attached image.').trim()}\n[Image attached; image bytes were used for this turn only and are not retained.]`
      : text;
    await appendExchange(id, memoryText, reply);

    return {
      reply,
      conversationId: id,
      historyMessagesUsed: history.length,
      modelUsed: routed.modelUsed,
      route: routed.route,
      fallbackUsed: routed.fallbackUsed,
      visionUnavailable: routed.visionUnavailable
    };
  });
}

export function resetConversation(conversationId) {
  const id = String(conversationId || '').trim();
  if (!id) throw new Error('conversationId is required');

  return serializeTurn(id, async () => {
    await clearConversation(id);
    return { conversationId: id, cleared: true };
  });
}

export function deleteConversation(conversationId, { actor = 'admin', ipAddress = null } = {}) {
  const id = String(conversationId || '').trim();
  if (!id) throw new Error('conversationId is required');
  const storageId = id.startsWith('conversation_') ? id : getConversationStorageId(id);

  return serializeTurn(id, async () => {
    await deleteFromStore(id);
    try {
      execute('DELETE FROM conversations_metadata WHERE conversation_id = ? OR storage_id = ?', [id, storageId]);
    } catch {
      // ignore
    }
    recordAuditLog({
      action: 'conversation.delete',
      actor,
      details: { storageId },
      ipAddress
    });
    return { conversationId: id, storageId, deleted: true };
  });
}

export async function listConversations({ limit = 50, offset = 0, search = '' } = {}) {
  let rows = [];
  let total = 0;
  const hasSearch = Boolean(search && search.trim());

  try {
    let sql = `
      SELECT m.*, c.status as contact_status, c.encrypted_metadata 
      FROM conversations_metadata m
      LEFT JOIN contacts c ON m.contact_id = c.contact_id
      ORDER BY m.last_message_at DESC
    `;
    if (!hasSearch) {
      sql += ' LIMIT ? OFFSET ?';
      rows = queryAll(sql, [limit, offset]);
      total = queryOne('SELECT COUNT(*) as count FROM conversations_metadata')?.count || 0;
    } else {
      rows = queryAll(sql);
      total = rows.length;
    }
  } catch {
    // If DB has not recorded metadata yet, fallback to encrypted store
    const stored = await getAllStoredConversations();
    total = stored.length;
    const slice = hasSearch ? stored : stored.slice(offset, offset + limit);
    rows = slice.map((s) => ({
      conversation_id: s.storageId,
      storage_id: s.storageId,
      contact_id: null,
      message_count: s.messageCount,
      last_message_at: s.updatedAt,
      created_at: s.updatedAt,
      updated_at: s.updatedAt,
      contact_status: null,
      encrypted_metadata: null
    }));
  }

  const items = rows.map((r) => {
    const meta = safeDecryptContactMetadata(r.encrypted_metadata);
    return {
      conversationId: r.conversation_id,
      storageId: r.storage_id,
      contactId: r.contact_id,
      pushName: meta.pushName,
      phoneNumber: meta.phoneNumber,
      contactStatus: r.contact_status,
      messageCount: r.message_count,
      lastMessageAt: r.last_message_at,
      updatedAt: r.updated_at
    };
  });

  if (hasSearch) {
    const q = search.trim().toLowerCase();
    const filtered = items.filter((i) =>
      (i.pushName && i.pushName.toLowerCase().includes(q)) ||
      (i.phoneNumber && i.phoneNumber.includes(q)) ||
      (i.conversationId && i.conversationId.toLowerCase().includes(q)) ||
      (i.storageId && i.storageId.toLowerCase().includes(q))
    );
    const paginated = filtered.slice(offset, offset + limit);
    return { total: filtered.length, limit, offset, items: paginated };
  }

  return { total, limit, offset, items };
}

export async function getConversationDetails(conversationId) {
  const id = String(conversationId || '').trim();
  if (!id) throw new Error('conversationId is required');

  let row = null;
  try {
    row = queryOne(`
      SELECT m.*, c.status as contact_status, c.encrypted_metadata 
      FROM conversations_metadata m
      LEFT JOIN contacts c ON m.contact_id = c.contact_id
      WHERE m.conversation_id = ? OR m.storage_id = ?
    `, [id, id]);
  } catch {
    // ignore
  }

  const storageId = row ? row.storage_id : (id.startsWith('conversation_') ? id : getConversationStorageId(id));
  const messagesData = await getConversationMessagesByStorageId(storageId);
  const meta = safeDecryptContactMetadata(row?.encrypted_metadata);

  return {
    conversationId: row?.conversation_id || id,
    storageId,
    contactId: row?.contact_id || null,
    pushName: meta.pushName,
    phoneNumber: meta.phoneNumber,
    contactStatus: row?.contact_status || null,
    messageCount: messagesData?.messages?.length || row?.message_count || 0,
    lastMessageAt: messagesData?.updatedAt || row?.last_message_at || null,
    messages: messagesData?.messages || []
  };
}

export async function getConversationMessages(conversationId) {
  const details = await getConversationDetails(conversationId);
  return {
    conversationId: details.conversationId,
    storageId: details.storageId,
    messageCount: details.messageCount,
    messages: details.messages
  };
}

export async function getMemoryStatistics() {
  const memoryStats = await getMemoryStats();
  let totalConversationsInDb = 0;
  try {
    totalConversationsInDb = queryOne('SELECT COUNT(*) as count FROM conversations_metadata')?.count || 0;
  } catch {
    // ignore
  }
  return {
    ...memoryStats,
    indexedConversations: totalConversationsInDb
  };
}