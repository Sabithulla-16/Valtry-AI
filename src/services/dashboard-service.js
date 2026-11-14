import { getWhatsAppStatus, getWhatsAppAccount } from './whatsapp-service.js';
import { getAiConfig } from './runtime-config-service.js';
import { getContactStatistics } from './contact-service.js';
import { getMemoryStats } from '../memory-store.js';
import { getModelHealthSnapshot } from '../model-health.js';
import { getMetricCounts, getAuditLogs } from './audit-service.js';
import { queryOne } from '../database/database.js';

const appStartedAt = Date.now();

export async function getDashboardSummary() {
  const waStatus = getWhatsAppStatus();
  const waAccount = getWhatsAppAccount();
  const ai = getAiConfig();
  const contactStats = getContactStatistics();
  const memoryStats = await getMemoryStats();
  const modelHealth = await getModelHealthSnapshot();
  const metricCounts = getMetricCounts({ since: new Date(0).toISOString() });

  const messagesProcessed = metricCounts['message.incoming'] || 0;
  const aiSuccess = metricCounts['ai.request.success'] || 0;
  const aiErrors = metricCounts['ai.request.failed'] || 0;
  const aiTotal = aiSuccess + aiErrors;

  const lastConnectionLog = queryOne(
    "SELECT created_at, action FROM audit_logs WHERE action LIKE 'whatsapp.%' ORDER BY id DESC LIMIT 1"
  );

  return {
    whatsapp: {
      status: waStatus.status,
      connected: waStatus.connected,
      connectedAt: waStatus.connectedAt,
      account: waAccount,
      lastConnectionEvent: lastConnectionLog ? {
        action: lastConnectionLog.action,
        timestamp: lastConnectionLog.created_at
      } : null
    },
    ai: {
      provider: 'groq',
      primaryTextModel: ai.textPrimaryModel,
      primaryModel: ai.textPrimaryModel,
      fallbackModels: ai.textFallbackModels || [],
      fallbackTextModels: ai.textFallbackModels || [],
      visionModel: ai.visionModel,
      modelAvailability: modelHealth
    },
    contacts: contactStats,
    conversations: {
      totalConversations: memoryStats.conversationCount,
      storedMessages: memoryStats.storedMessageCount,
      maxHistoryMessages: memoryStats.maxMessagesPerConversation,
      storageEncryption: memoryStats.storageEncryption
    },
    metrics: {
      messagesProcessed,
      aiRequests: aiTotal,
      aiSuccesses: aiSuccess,
      aiErrors,
      errorRatePercent: aiTotal > 0 ? Number(((aiErrors / aiTotal) * 100).toFixed(1)) : 0
    },
    uptimeSeconds: Math.floor(process.uptime()),
    startedAt: new Date(appStartedAt).toISOString()
  };
}

export function getDashboardActivity({ limit = 20 } = {}) {
  return getAuditLogs({ limit });
}

export function getDashboardUsage() {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const counts24h = getMetricCounts({ since: since24h });
  const countsAllTime = getMetricCounts({ since: new Date(0).toISOString() });

  return {
    last24Hours: counts24h,
    allTime: countsAllTime
  };
}

export async function getSystemHealth() {
  let dbOk = false;
  try {
    const res = queryOne('SELECT 1 as alive');
    dbOk = res?.alive === 1;
  } catch {
    dbOk = false;
  }

  let memoryOk = false;
  try {
    const stats = await getMemoryStats();
    memoryOk = Boolean(stats && stats.storageEncryption);
  } catch {
    memoryOk = false;
  }

  const waStatus = getWhatsAppStatus();

  return {
    status: dbOk && memoryOk ? 'healthy' : 'degraded',
    services: {
      database: dbOk ? 'ok' : 'error',
      memoryStore: memoryOk ? 'ok' : 'error',
      whatsapp: waStatus.connected ? 'connected' : waStatus.status.toLowerCase(),
      aiProvider: 'configured'
    },
    timestamp: new Date().toISOString()
  };
}

export function getSystemInfo() {
  const memUsage = process.memoryUsage();
  return {
    service: 'valtry-whatsapp-ai',
    version: '0.2.0',
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    uptimeSeconds: Math.floor(process.uptime()),
    memoryUsageMb: {
      rss: Number((memUsage.rss / (1024 * 1024)).toFixed(2)),
      heapTotal: Number((memUsage.heapTotal / (1024 * 1024)).toFixed(2)),
      heapUsed: Number((memUsage.heapUsed / (1024 * 1024)).toFixed(2))
    }
  };
}
