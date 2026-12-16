import { config } from './config.js';
import { getTextModelChain, getVisionModel, routeIncomingMessage } from './model-registry.js';

const FALLBACKABLE_STATUSES = new Set([404, 429, 498, 500, 502, 503, 504]);

export function buildRequestBody(modelId, messages) {
  const requestBody = { model: modelId, messages };
  const isQwen = typeof modelId === 'string' && modelId.toLowerCase().includes('qwen');
  const effort = isQwen ? config.qwenReasoningEffort : config.ossReasoningEffort;
  if (effort) {
    requestBody.reasoning_effort = effort;
  }
  requestBody.reasoning_format = 'hidden';
  return requestBody;
}

function toTextOnlyMessages(messages) {
  return messages.map((msg) => {
    if (typeof msg.content === 'string') return msg;
    if (Array.isArray(msg.content)) {
      const textParts = msg.content
        .filter((part) => part && part.type === 'text')
        .map((part) => part.text)
        .join(' ')
        .trim();
      const hasImage = msg.content.some((part) => part && part.type === 'image_url');
      const note = hasImage ? ' [Attached image unavailable; processed with text-only fallback]' : '';
      return {
        role: msg.role,
        content: (textParts || 'Please assist with the following request.') + note
      };
    }
    return msg;
  });
}

async function executeGroqChatCompletion(modelId, messages) {
  const apiKey = config.groqApiKey;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured');
  }

  const timeoutMs = config.groqTimeoutMs || 60000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const requestBody = buildRequestBody(modelId, messages);
  const completionsUrl = `${config.groqBaseUrl}/chat/completions`;

  try {
    const response = await fetch(completionsUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });

    const raw = await response.text();

    if (response.ok) {
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Groq returned invalid JSON for model ${modelId}`);
      }

      const choice = data?.choices?.[0]?.message?.content;
      const text = typeof choice === 'string'
        ? choice
        : Array.isArray(choice)
          ? choice.map((p) => p?.text || '').join('')
          : '';

      if (!text.trim()) {
        throw new Error(`Groq response from ${modelId} contained empty assistant content`);
      }

      return { text: text.trim(), model: modelId };
    }

    let detail = raw.slice(0, 500);
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error?.message) detail = parsed.error.message;
    } catch {
      // ignore
    }

    const error = new Error(`Groq ${modelId} HTTP ${response.status}: ${detail}`);
    error.status = response.status;
    error.modelId = modelId;
    error.fallbackable = FALLBACKABLE_STATUSES.has(response.status);
    throw error;
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error(`Groq request to ${modelId} timed out after ${timeoutMs}ms`);
      timeoutErr.fallbackable = true;
      timeoutErr.modelId = modelId;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Stateless AI Router entry point
 * Pure input -> output. Does not query any DB, cache, or history store.
 * @param {{ messages: Array<{ role: string, content: string|Array }>, hasMedia?: boolean }} options
 * @returns {Promise<{ text: string, model: string }>}
 */
export async function routeAI({ messages, hasMedia = false }) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('routeAI requires a non-empty messages array');
  }

  const failures = [];

  // Vision routing if hasMedia is true
  if (hasMedia) {
    const visionModel = getVisionModel() || config.visionModel;
    try {
      return await executeGroqChatCompletion(visionModel, messages);
    } catch (err) {
      failures.push(`${visionModel}: ${err.message}`);
      console.warn(`[Router] Vision model ${visionModel} failed (${err.message}). Cascading to text fallback...`);
    }

    // Vision failed: cascade to text models using text-only sanitized payload
    const textMessages = toTextOnlyMessages(messages);
    const textChain = getTextModelChain();

    for (const modelId of textChain) {
      try {
        const result = await executeGroqChatCompletion(modelId, textMessages);
        const notice = '📷 I cannot view the attached image right now because the vision model is temporarily unavailable.\n\n';
        return {
          text: `${notice}${result.text}`,
          model: result.model
        };
      } catch (err) {
        failures.push(`${modelId}: ${err.message}`);
        console.warn(`[Router] Fallback model ${modelId} failed: ${err.message}`);
        if (!err.fallbackable) {
          // Non-retryable error (e.g. invalid auth), stop cascade
          throw err;
        }
      }
    }

    throw new Error(`Vision and text fallback models failed. ${failures.join(' | ')}`);
  }

  // Text routing cascade
  const candidates = getTextModelChain();
  for (const modelId of candidates) {
    try {
      return await executeGroqChatCompletion(modelId, messages);
    } catch (err) {
      failures.push(`${modelId}: ${err.message}`);
      console.warn(`[Router] Model ${modelId} failed: ${err.message}`);
      if (!err.fallbackable) {
        throw err;
      }
    }
  }

  throw new Error(`All text models in fallback cascade failed. ${failures.join(' | ')}`);
}

/** Routing helper preserved for compatibility */
export function classifyIncomingMessage({ image } = {}) {
  return routeIncomingMessage({ image });
}

export function getTextFallbackChain() {
  return getTextModelChain();
}

export function getVisionRouteModel() {
  return getVisionModel();
}
