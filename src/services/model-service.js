import { getAiConfig, updateCategoryConfig, getProviderCredentials } from './runtime-config-service.js';
import { getTextModelChain, getVisionModel } from '../model-registry.js';
import { getModelHealthSnapshot } from '../model-health.js';
import { emitSocketEvent } from '../realtime/socket-events.js';

export const KNOWN_MODELS = [
  {
    id: 'openai/gpt-oss-120b',
    name: 'OpenAI GPT OSS 120B (Reasoning)',
    capabilities: ['text'],
    recommendedRole: 'primary-text',
    contextWindow: '128k'
  },
  {
    id: 'openai/gpt-oss-20b',
    name: 'OpenAI GPT OSS 20B (Reasoning)',
    capabilities: ['text'],
    recommendedRole: 'text-fallback',
    contextWindow: '128k'
  },
  {
    id: 'qwen/qwen3.8-27b',
    name: 'Qwen 3.8 27B (Vision & Text)',
    capabilities: ['text', 'image'],
    supportsVision: true,
    recommendedRole: 'vision',
    contextWindow: '128k'
  },
  {
    id: 'allam-2-7b',
    name: 'Allam 2 7B',
    capabilities: ['text'],
    recommendedRole: 'text',
    contextWindow: '4k'
  }
];

export async function getModelStatus() {
  const ai = getAiConfig();
  const health = await getModelHealthSnapshot();
  return {
    primaryTextModel: ai.textPrimaryModel,
    textFallbackModels: ai.textFallbackModels,
    visionModel: ai.visionModel,
    routing: {
      text: getTextModelChain(),
      image: [getVisionModel()]
    },
    health
  };
}

export async function getAvailableModelsList() {
  const ai = getAiConfig();
  let models = [...KNOWN_MODELS];

  try {
    const creds = getProviderCredentials('groq');
    if (creds?.apiKey) {
      const baseUrl = creds.baseUrl || 'https://api.groq.com/openai/v1';
      const response = await fetch(`${baseUrl}/models`, {
        headers: { Authorization: `Bearer ${creds.apiKey}` }
      });
      if (response.ok) {
        const json = await response.json();
        const liveModels = Array.isArray(json?.data) ? json.data : [];
        const chatModels = liveModels.filter((m) => {
          const id = m.id || '';
          return !id.startsWith('whisper') && !id.includes('guard') && !id.includes('orpheus');
        });

        if (chatModels.length > 0) {
          models = chatModels.map((m) => {
            const known = KNOWN_MODELS.find((k) => k.id === m.id);
            const isVision = m.id.includes('qwen') || m.id.includes('vision');
            return {
              id: m.id,
              name: known?.name || m.id,
              capabilities: isVision ? ['text', 'image'] : ['text'],
              supportsVision: isVision,
              contextWindow: m.context_window ? `${Math.round(m.context_window / 1024)}k` : '128k',
              recommendedRole: known?.recommendedRole || (isVision ? 'vision' : 'text')
            };
          });
        }
      }
    }
  } catch (err) {
    console.warn('[Model Service] Could not fetch live Groq models catalog:', err.message);
  }

  return models.map((m) => ({
    ...m,
    isPrimaryText: m.id === ai.textPrimaryModel,
    isFallback: (ai.textFallbackModels || []).includes(m.id),
    isVision: m.id === ai.visionModel
  }));
}

export function updateModelConfiguration({ textPrimaryModel, textFallbackModels, visionModel }, { actor = 'admin', ipAddress = null } = {}) {
  const updates = {};
  if (textPrimaryModel) updates.textPrimaryModel = textPrimaryModel;
  if (textFallbackModels !== undefined) updates.textFallbackModels = textFallbackModels;
  if (visionModel) updates.visionModel = visionModel;

  const updatedAi = updateCategoryConfig('ai', updates, { actor, ipAddress });
  emitSocketEvent('model.status.updated', {
    primaryTextModel: updatedAi.textPrimaryModel,
    textFallbackModels: updatedAi.textFallbackModels,
    visionModel: updatedAi.visionModel
  });
  return updatedAi;
}

export async function testProviderConnection(options = {}) {
  const creds = (options && options.apiKey) 
    ? { apiKey: String(options.apiKey).trim(), baseUrl: options.baseUrl }
    : getProviderCredentials('groq');

  if (!creds?.apiKey) {
    throw new Error('Groq provider credentials are not configured');
  }

  const baseUrl = creds.baseUrl || 'https://api.groq.com/openai/v1';
  const url = `${baseUrl}/models`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${creds.apiKey}`
    }
  });

  if (!response.ok) {
    const errorText = await response.text();
    let message = `Provider connection failed (HTTP ${response.status})`;
    try {
      const parsed = JSON.parse(errorText);
      if (parsed.error?.message) {
        message = parsed.error.message;
      }
    } catch {
      // keep fallback
    }
    throw new Error(message);
  }

  const data = await response.json();
  return {
    success: true,
    provider: 'groq',
    modelsAvailable: Array.isArray(data?.data) ? data.data.length : 0,
    timestamp: new Date().toISOString()
  };
}

export async function testModelCompletion(modelOrOptions) {
  const creds = getProviderCredentials('groq');
  if (!creds?.apiKey) {
    throw new Error('Groq provider credentials are not configured');
  }

  let modelId;
  let userPrompt = 'Say "hello" and nothing else.';
  let customSystemPrompt;

  if (typeof modelOrOptions === 'object' && modelOrOptions !== null) {
    modelId = modelOrOptions.modelId || modelOrOptions.model;
    if (typeof modelOrOptions.prompt === 'string' && modelOrOptions.prompt.trim()) {
      userPrompt = modelOrOptions.prompt.trim();
    }
    if (typeof modelOrOptions.systemPrompt === 'string') {
      customSystemPrompt = modelOrOptions.systemPrompt;
    }
  } else if (typeof modelOrOptions === 'string') {
    modelId = modelOrOptions;
  }

  const ai = getAiConfig();
  const targetModel = modelId || ai.textPrimaryModel;
  const activeSystemPrompt = (customSystemPrompt !== undefined && customSystemPrompt.trim())
    ? customSystemPrompt.trim()
    : (ai.systemPrompt || '').trim();

  const baseUrl = creds.baseUrl || 'https://api.groq.com/openai/v1';
  const url = `${baseUrl}/chat/completions`;

  const messages = [];
  if (activeSystemPrompt) {
    messages.push({ role: 'system', content: activeSystemPrompt });
  }
  messages.push({ role: 'user', content: userPrompt });

  const requestBody = {
    model: targetModel,
    messages,
    max_tokens: 1024
  };

  if (targetModel.includes('gpt-oss') || targetModel.includes('qwen')) {
    requestBody.reasoning_format = 'hidden';
    requestBody.reasoning_effort = 'low';
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Model test failed for ${targetModel} (HTTP ${response.status}): ${errorText.slice(0, 300)}`);
  }

  const data = await response.json();
  const reply = data?.choices?.[0]?.message?.content || '';
  return {
    success: true,
    modelId: targetModel,
    reply: reply.trim(),
    durationMs: data?.usage?.total_time ? Math.round(data.usage.total_time * 1000) : 0
  };
}
