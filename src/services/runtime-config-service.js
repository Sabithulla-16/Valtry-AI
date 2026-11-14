import { config as envConfig } from '../config.js';
import { execute, queryAll, queryOne, transaction } from '../database/database.js';
import {
  encryptDatabasePayload,
  decryptDatabasePayload
} from '../security/crypto-store.js';
import { emitSocketEvent } from '../realtime/socket-events.js';
import { recordAuditLog } from './audit-service.js';

let activeConfig = null;

function getDefaultConfig() {
  return {
    ai: {
      systemPrompt: envConfig.systemPrompt,
      textPrimaryModel: envConfig.textPrimaryModel,
      textFallbackModels: [...envConfig.textFallbackModels],
      visionModel: envConfig.visionModel,
      ossReasoningEffort: envConfig.ossReasoningEffort,
      qwenReasoningEffort: envConfig.qwenReasoningEffort,
      maxHistoryMessages: envConfig.maxHistoryMessages,
      groqTimeoutMs: envConfig.groqTimeoutMs,
      maxImageBytes: envConfig.maxImageBytes,
      imageProcessingEnabled: true,
      aiResponseEnabled: true,
      conversationMemoryEnabled: true
    },
    whatsapp: {
      whatsappAutoStart: envConfig.whatsappEnabled,
      whatsappDryRun: envConfig.whatsappDryRun,
      allowGroups: envConfig.allowGroups,
      autoReconnect: true,
      aiResponseEnabled: true
    },
    response: {
      assistantName: 'Valtry AI',
      systemPrompt: envConfig.systemPrompt,
      responseStyle: 'friendly-concise',
      responseLanguage: 'auto',
      formattingPreferences: {
        boldKeyPhrases: true,
        bullets: true,
        codeBlocks: true
      },
      maxResponseLength: 4000
    },
    api: {
      port: envConfig.port,
      host: envConfig.host,
      corsAllowedOrigins: ['*']
    }
  };
}

export function initializeRuntimeConfig() {
  const defaults = getDefaultConfig();
  const rows = queryAll('SELECT category, key, value FROM runtime_settings');

  activeConfig = JSON.parse(JSON.stringify(defaults));

  for (const row of rows) {
    if (activeConfig[row.category]) {
      try {
        activeConfig[row.category][row.key] = JSON.parse(row.value);
      } catch {
        activeConfig[row.category][row.key] = row.value;
      }
    }
  }

  // Ensure default provider credentials from env exist in DB if not already present
  if (envConfig.groqApiKey) {
    const existingCreds = queryOne('SELECT provider FROM provider_credentials WHERE provider = ?', ['groq']);
    if (!existingCreds) {
      setProviderCredentials('groq', {
        apiKey: envConfig.groqApiKey,
        baseUrl: envConfig.groqBaseUrl
      });
    }
  }

  return activeConfig;
}

export function getRuntimeConfig() {
  if (!activeConfig) initializeRuntimeConfig();

  // Return deep copy with sensitive info masked
  const copy = JSON.parse(JSON.stringify(activeConfig));
  const creds = queryOne('SELECT provider FROM provider_credentials WHERE provider = ?', ['groq']);

  copy.provider = {
    provider: 'groq',
    configured: Boolean(creds || envConfig.groqApiKey),
    masked: true
  };

  return copy;
}

export function getAiConfig() {
  if (!activeConfig) initializeRuntimeConfig();
  return JSON.parse(JSON.stringify(activeConfig.ai));
}

export function getWhatsAppConfig() {
  if (!activeConfig) initializeRuntimeConfig();
  return JSON.parse(JSON.stringify(activeConfig.whatsapp));
}

export function getResponseConfig() {
  if (!activeConfig) initializeRuntimeConfig();
  return JSON.parse(JSON.stringify(activeConfig.response));
}

export function getApiConfig() {
  if (!activeConfig) initializeRuntimeConfig();
  return JSON.parse(JSON.stringify(activeConfig.api));
}

export function validateAiConfig(aiUpdates) {
  if (aiUpdates.systemPrompt !== undefined) {
    if (typeof aiUpdates.systemPrompt !== 'string' || !aiUpdates.systemPrompt.trim()) {
      throw new Error('systemPrompt must be a non-empty string');
    }
  }
  if (aiUpdates.textPrimaryModel !== undefined) {
    if (typeof aiUpdates.textPrimaryModel !== 'string' || !aiUpdates.textPrimaryModel.trim()) {
      throw new Error('textPrimaryModel must be a valid model identifier');
    }
  }
  if (aiUpdates.textFallbackModels !== undefined) {
    if (!Array.isArray(aiUpdates.textFallbackModels)) {
      throw new Error('textFallbackModels must be an array of model identifiers');
    }
  }
  if (aiUpdates.visionModel !== undefined) {
    if (typeof aiUpdates.visionModel !== 'string' || !aiUpdates.visionModel.trim()) {
      throw new Error('visionModel must be a valid model identifier');
    }
  }
  if (aiUpdates.maxHistoryMessages !== undefined) {
    const num = Number(aiUpdates.maxHistoryMessages);
    if (!Number.isInteger(num) || num < 1 || num > 100) {
      throw new Error('maxHistoryMessages must be an integer between 1 and 100');
    }
  }
  if (aiUpdates.groqTimeoutMs !== undefined) {
    const num = Number(aiUpdates.groqTimeoutMs);
    if (!Number.isFinite(num) || num < 1000 || num > 300000) {
      throw new Error('groqTimeoutMs must be between 1000 and 300000 ms');
    }
  }
  if (aiUpdates.maxImageBytes !== undefined) {
    const num = Number(aiUpdates.maxImageBytes);
    if (!Number.isFinite(num) || num < 1024 || num > 50000000) {
      throw new Error('maxImageBytes must be between 1KB and 50MB');
    }
  }
}

export function updateCategoryConfig(category, updates, { actor = 'admin', ipAddress = null } = {}) {
  if (!activeConfig) initializeRuntimeConfig();
  if (!activeConfig[category]) {
    throw new Error(`Invalid configuration category: ${category}`);
  }

  if (category === 'ai') {
    if (updates.primaryModel !== undefined && updates.textPrimaryModel === undefined) {
      updates.textPrimaryModel = updates.primaryModel;
    }
    if (updates.fallbackModels !== undefined && updates.textFallbackModels === undefined) {
      updates.textFallbackModels = updates.fallbackModels;
    }
    if (updates.groqApiKey || updates.apiKey) {
      setProviderCredentials('groq', {
        apiKey: updates.groqApiKey || updates.apiKey,
        baseUrl: updates.baseUrl
      }, { actor, ipAddress });
    }
    validateAiConfig(updates);
  }

  const now = new Date().toISOString();

  transaction((db) => {
    const stmt = db.prepare(`
      INSERT INTO runtime_settings (category, key, value, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(category, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);

    for (const [key, val] of Object.entries(updates)) {
      if (key in activeConfig[category]) {
        activeConfig[category][key] = val;
        stmt.run(category, key, JSON.stringify(val), now);
      }
    }

    // Atomically persist synced systemPrompt to SQLite for both categories
    if (category === 'ai' && updates.systemPrompt !== undefined) {
      activeConfig.response.systemPrompt = updates.systemPrompt;
      stmt.run('response', 'systemPrompt', JSON.stringify(updates.systemPrompt), now);
    } else if (category === 'response' && updates.systemPrompt !== undefined) {
      activeConfig.ai.systemPrompt = updates.systemPrompt;
      stmt.run('ai', 'systemPrompt', JSON.stringify(updates.systemPrompt), now);
    }
  });

  const sanitizedDetails = { ...updates };
  if ('apiKey' in sanitizedDetails) sanitizedDetails.apiKey = '***REDACTED***';
  if ('groqApiKey' in sanitizedDetails) sanitizedDetails.groqApiKey = '***REDACTED***';
  if ('password' in sanitizedDetails) sanitizedDetails.password = '***REDACTED***';
  if ('secret' in sanitizedDetails) sanitizedDetails.secret = '***REDACTED***';

  recordAuditLog({
    action: `config.update.${category}`,
    actor,
    details: sanitizedDetails,
    ipAddress
  });

  emitSocketEvent('config.updated', {
    category,
    settings: activeConfig[category]
  });

  return activeConfig[category];
}

export function resetCategoryConfig(category, { actor = 'admin', ipAddress = null } = {}) {
  if (!activeConfig) initializeRuntimeConfig();
  const defaults = getDefaultConfig();
  if (!defaults[category]) {
    throw new Error(`Invalid configuration category: ${category}`);
  }

  transaction((db) => {
    db.prepare('DELETE FROM runtime_settings WHERE category = ?').run(category);
    if (category === 'ai') {
      db.prepare('DELETE FROM runtime_settings WHERE category = ? AND key = ?').run('response', 'systemPrompt');
    } else if (category === 'response') {
      db.prepare('DELETE FROM runtime_settings WHERE category = ? AND key = ?').run('ai', 'systemPrompt');
    }
  });

  activeConfig[category] = JSON.parse(JSON.stringify(defaults[category]));
  if (category === 'ai') {
    activeConfig.response.systemPrompt = defaults.response.systemPrompt;
  } else if (category === 'response') {
    activeConfig.ai.systemPrompt = defaults.ai.systemPrompt;
  }

  recordAuditLog({
    action: `config.reset.${category}`,
    actor,
    details: { category },
    ipAddress
  });

  emitSocketEvent('config.updated', {
    category,
    settings: activeConfig[category]
  });

  return activeConfig[category];
}

export function resetAllConfig({ actor = 'admin', ipAddress = null } = {}) {
  transaction((db) => {
    db.prepare('DELETE FROM runtime_settings').run();
  });
  activeConfig = getDefaultConfig();

  recordAuditLog({
    action: 'config.reset_all',
    actor,
    details: {},
    ipAddress
  });

  emitSocketEvent('config.updated', {
    category: 'all',
    settings: getRuntimeConfig()
  });

  return getRuntimeConfig();
}

export function getProviderCredentials(provider = 'groq') {
  const row = queryOne('SELECT encrypted_data FROM provider_credentials WHERE provider = ?', [provider]);
  if (!row) {
    if (provider === 'groq' && envConfig.groqApiKey) {
      return {
        apiKey: envConfig.groqApiKey,
        baseUrl: envConfig.groqBaseUrl
      };
    }
    return null;
  }

  try {
    const envelope = JSON.parse(row.encrypted_data);
    return decryptDatabasePayload(`provider:${provider}`, envelope);
  } catch (error) {
    console.error(`[Credentials] Failed to decrypt provider credentials for ${provider}:`, error.message);
    return null;
  }
}

export function setProviderCredentials(provider, { apiKey, baseUrl }, { actor = 'admin', ipAddress = null } = {}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanUrl = String(baseUrl || 'https://api.groq.com/openai/v1').trim().replace(/\/+$/, '');

  if (!cleanKey) {
    throw new Error('API key is required');
  }

  const envelope = encryptDatabasePayload(`provider:${provider}`, {
    apiKey: cleanKey,
    baseUrl: cleanUrl
  });

  const now = new Date().toISOString();
  transaction((db) => {
    db.prepare(`
      INSERT INTO provider_credentials (provider, encrypted_data, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(provider) DO UPDATE SET encrypted_data = excluded.encrypted_data, updated_at = excluded.updated_at
    `).run(provider, JSON.stringify(envelope), now);
  });

  if (provider === 'groq') {
    envConfig.groqApiKey = cleanKey;
  }

  recordAuditLog({
    action: 'provider.credentials_updated',
    actor,
    details: { provider, baseUrl: cleanUrl },
    ipAddress
  });

  return { success: true, provider, configured: true, masked: true };
}
