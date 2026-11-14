import assert from 'node:assert/strict';
import { initializeDatabase, closeDatabase } from '../src/database/database.js';
import { initializeMemoryStore, appendExchange, clearConversation } from '../src/memory-store.js';
import { initializeRuntimeConfig } from '../src/services/runtime-config-service.js';
import {
  listConversations,
  getConversationDetails,
  getConversationMessages,
  deleteConversation,
  getMemoryStatistics
} from '../src/conversation-service.js';
import {
  getDashboardSummary,
  getDashboardActivity,
  getDashboardUsage,
  getSystemHealth,
  getSystemInfo
} from '../src/services/dashboard-service.js';
import { recordMetric, recordAuditLog } from '../src/services/audit-service.js';

console.log('Testing Conversations and Dashboard Services...');

closeDatabase();
await initializeDatabase(':memory:');
await initializeMemoryStore();
initializeRuntimeConfig();

// 1. Append a test exchange
const convId = 'whatsapp:919988776655@s.whatsapp.net';
await appendExchange(convId, 'Hello assistant', 'Hello! How can I help you?');

// 2. List conversations
const convList = await listConversations({ limit: 10 });
assert.ok(convList.items.length >= 1);
assert.equal(convList.total >= 1, true);

// 3. Get conversation details and decrypted messages
const details = await getConversationDetails(convId);
assert.equal(details.messageCount, 2);
assert.equal(details.messages[0].role, 'user');
assert.equal(details.messages[0].content, 'Hello assistant');
assert.equal(details.messages[1].role, 'assistant');
assert.equal(details.messages[1].content, 'Hello! How can I help you?');

const messagesOnly = await getConversationMessages(convId);
assert.equal(messagesOnly.messages.length, 2);

// 4. Memory statistics
const memStats = await getMemoryStatistics();
assert.ok(memStats.conversationCount >= 1);
assert.ok(memStats.storedMessageCount >= 2);
assert.equal(memStats.storageEncryption, 'AES-256-GCM');

// 5. Audit & Activity metrics
recordAuditLog({ action: 'test.action', actor: 'test-admin', details: { test: true } });
recordMetric({ metricType: 'message.incoming', metadata: { count: 1 } });
recordMetric({ metricType: 'ai.request.success', metadata: { model: 'test' } });

const activity = getDashboardActivity({ limit: 10 });
assert.ok(activity.items.length >= 1);

const usage = getDashboardUsage();
assert.equal(usage.allTime['message.incoming'], 1);
assert.equal(usage.allTime['ai.request.success'], 1);

// 6. Dashboard summary
const summary = await getDashboardSummary();
assert.equal(summary.whatsapp.status, 'DISCONNECTED');
assert.equal(summary.ai.provider, 'groq');
assert.ok(summary.uptimeSeconds >= 0);
assert.equal(summary.metrics.messagesProcessed, 1);
assert.equal(summary.metrics.aiSuccesses, 1);
assert.equal(summary.metrics.aiErrors, 0);

// 7. System health & info
const health = await getSystemHealth();
assert.equal(health.status, 'healthy');
assert.equal(health.services.database, 'ok');
assert.equal(health.services.memoryStore, 'ok');

const info = getSystemInfo();
assert.equal(info.service, 'valtry-whatsapp-ai');
assert.ok(info.memoryUsageMb.heapUsed > 0);

// 8. Delete conversation
const delRes = await deleteConversation(convId);
assert.equal(delRes.deleted, true);

const afterDel = await getConversationDetails(convId);
assert.equal(afterDel.messages.length, 0);

closeDatabase();
console.log('PASS: Conversations and Dashboard test completed successfully.');
