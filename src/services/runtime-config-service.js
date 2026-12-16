import { config as envConfig } from '../config.js';
import { recordAuditLog } from './audit-service.js';
import { getSupabaseAdmin } from '../supabase.js';
import { updateFirewallSettings } from './firewall-service.js';

let activeConfig = null;
let ephemeralProviderCredentials = {
  groq: {
    apiKey: envConfig.groqApiKey || '',
    baseUrl: envConfig.groqBaseUrl || 'https://api.groq.com/openai/v1'
  }
};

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
      conversationMemoryEnabled: false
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
      corsAllowedOrigins: envConfig.corsAllowedOrigins?.length ? [...envConfig.corsAllowedOrigins] : ['*']
    }
  };
}

function persistCategoryToSupabase(category, data) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !category) return;
  supabase
    .from('valtry_runtime_config')
    .upsert({ category, data, updated_at: new Date().toISOString() }, { onConflict: 'category' })
    .then(({ error }) => {
      if (error) console.warn(`[Config Supabase] Failed to persist ${category}:`, error.message);
    });
}

export async function hydrateRuntimeConfigFromSupabase() {
  if (!activeConfig) initializeRuntimeConfig();
  const supabase = getSupabaseAdmin();
  if (!supabase) return activeConfig;

  try {
    const { data: rows, error } = await supabase
      .from('valtry_runtime_config')
      .select('category, data');
    if (!error && Array.isArray(rows)) {
      for (const row of rows) {
        if (row.category && activeConfig[row.category] && row.data && typeof row.data === 'object') {
          activeConfig[row.category] = { ...activeConfig[row.category], ...row.data };
        }
      }
      // Keep corsAllowedOrigins from env if env explicitly sets non-wildcard origins
      if (envConfig.corsAllowedOrigins?.length && !envConfig.corsAllowedOrigins.includes('*')) {
        activeConfig.api.corsAllowedOrigins = [...envConfig.corsAllowedOrigins];
      }
      // Sync hydrated dryRun and model into firewallSettings
      updateFirewallSettings({
        dryRun: Boolean(activeConfig.whatsapp.whatsappDryRun),
        model: activeConfig.ai.textPrimaryModel
      });
    }
  } catch (err) {
    console.warn('[Config Supabase] Hydration error:', err.message);
  }
  return activeConfig;
}

export function initializeRuntimeConfig() {
  activeConfig = getDefaultConfig();
  for (const cat of ['ai', 'whatsapp', 'response', 'api']) {
    persistCategoryToSupabase(cat, activeConfig[cat]);
  }
  ephemeralProviderCredentials.groq = {
    apiKey: envConfig.groqApiKey || '',
    baseUrl: envConfig.groqBaseUrl || 'https://api.groq.com/openai/v1'
  };
  return activeConfig;
}

export function getRuntimeConfig() {
  if (!activeConfig) initializeRuntimeConfig();
  const copy = JSON.parse(JSON.stringify(activeConfig));
  copy.provider = {
    provider: 'groq',
    configured: Boolean(ephemeralProviderCredentials.groq?.apiKey),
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

  for (const [key, val] of Object.entries(updates)) {
    if (key in activeConfig[category]) {
      activeConfig[category][key] = val;
    }
  }

  if (category === 'ai' && updates.systemPrompt !== undefined) {
    activeConfig.response.systemPrompt = updates.systemPrompt;
  } else if (category === 'response' && updates.systemPrompt !== undefined) {
    activeConfig.ai.systemPrompt = updates.systemPrompt;
  }

  const sanitizedDetails = { ...updates };
  if ('apiKey' in sanitizedDetails) sanitizedDetails.apiKey = '***REDACTED***';
  if ('groqApiKey' in sanitizedDetails) sanitizedDetails.groqApiKey = '***REDACTED***';

  persistCategoryToSupabase(category, activeConfig[category]);
  if (category === 'ai') {
    persistCategoryToSupabase('response', activeConfig.response);
    if (updates.textPrimaryModel) {
      updateFirewallSettings({ model: updates.textPrimaryModel });
    }
  }
  if (category === 'whatsapp' && updates.whatsappDryRun !== undefined) {
    updateFirewallSettings({ dryRun: Boolean(updates.whatsappDryRun) });
  }
  if (category === 'response') persistCategoryToSupabase('ai', activeConfig.ai);

  recordAuditLog({
    action: `config.update.${category}`,
    actor,
    details: sanitizedDetails,
    ipAddress
  });

  return activeConfig[category];
}

export function resetCategoryConfig(category, { actor = 'admin', ipAddress = null } = {}) {
  if (!activeConfig) initializeRuntimeConfig();
  const defaults = getDefaultConfig();
  if (!defaults[category]) {
    throw new Error(`Invalid configuration category: ${category}`);
  }

  activeConfig[category] = JSON.parse(JSON.stringify(defaults[category]));
  if (category === 'ai') {
    activeConfig.response.systemPrompt = defaults.response.systemPrompt;
  } else if (category === 'response') {
    activeConfig.ai.systemPrompt = defaults.ai.systemPrompt;
  }

  persistCategoryToSupabase(category, activeConfig[category]);
  if (category === 'ai') {
    persistCategoryToSupabase('response', activeConfig.response);
    if (updates.textPrimaryModel) {
      updateFirewallSettings({ model: updates.textPrimaryModel });
    }
  }
  if (category === 'whatsapp' && updates.whatsappDryRun !== undefined) {
    updateFirewallSettings({ dryRun: Boolean(updates.whatsappDryRun) });
  }
  if (category === 'response') persistCategoryToSupabase('ai', activeConfig.ai);

  recordAuditLog({
    action: `config.reset.${category}`,
    actor,
    details: { category },
    ipAddress
  });

  return activeConfig[category];
}

export function resetAllConfig({ actor = 'admin', ipAddress = null } = {}) {
  activeConfig = getDefaultConfig();
  for (const cat of ['ai', 'whatsapp', 'response', 'api']) {
    persistCategoryToSupabase(cat, activeConfig[cat]);
  }

  recordAuditLog({
    action: 'config.reset_all',
    actor,
    details: {},
    ipAddress
  });

  return getRuntimeConfig();
}

export function getProviderCredentials(provider = 'groq') {
  if (ephemeralProviderCredentials[provider]?.apiKey) {
    return ephemeralProviderCredentials[provider];
  }
  if (provider === 'groq' && envConfig.groqApiKey) {
    return {
      apiKey: envConfig.groqApiKey,
      baseUrl: envConfig.groqBaseUrl
    };
  }
  return null;
}

export function setProviderCredentials(provider, { apiKey, baseUrl }, { actor = 'admin', ipAddress = null } = {}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanUrl = String(baseUrl || 'https://api.groq.com/openai/v1').trim().replace(/\/+$/, '');

  if (!cleanKey) {
    throw new Error('API key is required');
  }

  ephemeralProviderCredentials[provider] = {
    apiKey: cleanKey,
    baseUrl: cleanUrl
  };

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
