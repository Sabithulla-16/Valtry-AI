import { config, validateGroqConfig as validateStaticGroqConfig } from './config.js';
import { sanitizeMemoryContent } from './memory-store.js';
import { classifyIncomingMessage } from './model-router.js';
import {
  classifyModelLimit,
  isModelAvailable,
  markModelUnavailable,
  recordModelSuccess
} from './model-health.js';
import { getAiConfig, getProviderCredentials } from './services/runtime-config-service.js';

function getActiveAi() {
  try {
    return getAiConfig();
  } catch {
    return config;
  }
}

function getActiveGroqCredentials() {
  try {
    const creds = getProviderCredentials('groq');
    if (creds?.apiKey) return creds;
  } catch {
    // fallback
  }
  return {
    apiKey: config.groqApiKey,
    baseUrl: config.groqBaseUrl
  };
}

const SUPPORTED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const RETRYABLE_STATUSES = new Set([404, 429, 498, 500, 502, 503, 504]);
const TRANSIENT_RETRY_STATUSES = new Set([500, 502, 503, 504]);
const MAX_TRANSIENT_RETRIES = 1;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelayMs(headers, fallbackMs) {
  const raw = headers?.get?.('retry-after');
  if (!raw) return fallbackMs;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.min(10000, Math.max(250, seconds * 1000));
  const dateDelay = Date.parse(raw) - Date.now();
  return Number.isFinite(dateDelay) && dateDelay > 0
    ? Math.min(10000, dateDelay)
    : fallbackMs;
}

function readErrorDetail(raw) {
  try {
    const parsed = JSON.parse(raw);
    return parsed?.error?.message || raw.slice(0, 500);
  } catch {
    return raw.slice(0, 500);
  }
}

export function buildUserMessage({ text, image } = {}) {
  const prompt = String(text || '').trim() ||
    (image ? 'Please analyze the attached image. Describe what is visible and read any legible text.' : '');
  if (!prompt) throw new Error('A text prompt or image is required.');
  if (!image) return { role: 'user', content: prompt };

  if (typeof image.dataUrl !== 'string') throw new TypeError('Image data URL is required.');
  const match = image.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match || !SUPPORTED_IMAGE_MIME_TYPES.has(match[1])) {
    throw new Error('Image must be a valid JPEG, PNG, or WebP Base64 data URL.');
  }

  return {
    role: 'user',
    content: [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: image.dataUrl } }
    ]
  };
}

export function buildRequestBody(modelId, messages) {
  const requestBody = { model: modelId, messages };
  const ai = getActiveAi();
  const isQwen = modelId === (ai.visionModel || config.visionModel);
  const effort = isQwen ? (ai.qwenReasoningEffort ?? config.qwenReasoningEffort) : (ai.ossReasoningEffort ?? config.ossReasoningEffort);
  if (effort) requestBody.reasoning_effort = effort;
  // Keep reasoning out of WhatsApp messages; only the final answer is needed.
  requestBody.reasoning_format = 'hidden';
  return requestBody;
}

async function requestModelCompletion(modelId, messages) {
  const requestBody = buildRequestBody(modelId, messages);
  const ai = getActiveAi();
  const creds = getActiveGroqCredentials();
  const timeoutMs = ai.groqTimeoutMs || config.groqTimeoutMs;
  const completionsUrl = `${creds.baseUrl || config.groqBaseUrl}/chat/completions`;

  for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    let raw;
    try {
      response = await fetch(completionsUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal
      });
      raw = await response.text();
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new Error(`Groq request to ${modelId} timed out after ${timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }

    if (response.ok) {
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Groq returned invalid JSON from ${modelId}`);
      }
      const content = data?.choices?.[0]?.message?.content;
      const reply = typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content.map((part) => part?.text || '').join('')
          : '';
      if (!reply.trim()) throw new Error(`Groq response from ${modelId} contained no assistant text`);
      await recordModelSuccess(modelId, response.headers);
      return reply.trim();
    }

    const detail = readErrorDetail(raw);
    if (TRANSIENT_RETRY_STATUSES.has(response.status) && attempt < MAX_TRANSIENT_RETRIES) {
      const delay = retryDelayMs(response.headers, 1200 * (attempt + 1));
      console.warn(`[Router] ${modelId} returned HTTP ${response.status}; retrying once in ${delay} ms.`);
      await sleep(delay);
      continue;
    }

    if (RETRYABLE_STATUSES.has(response.status)) {
      const limit = classifyModelLimit(response.headers, response.status, detail);
      await markModelUnavailable(modelId, limit);
      const error = new Error(`Groq ${modelId} returned HTTP ${response.status}: ${detail}`);
      error.fallbackable = true;
      error.status = response.status;
      error.modelId = modelId;
      error.limit = limit;
      throw error;
    }

    // Auth, permission, malformed requests, and other non-capacity errors are not model fallbacks.
    const error = new Error(`Groq ${modelId} returned HTTP ${response.status}: ${detail}`);
    error.status = response.status;
    error.modelId = modelId;
    throw error;
  }

  throw new Error(`Groq request to ${modelId} ended unexpectedly.`);
}

function makeMessages({ text, history = [], image }) {
  const ai = getActiveAi();
  const maxHistory = ai.maxHistoryMessages || config.maxHistoryMessages;
  const safeHistory = history
    .slice(-maxHistory)
    .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
    .map((item) => ({ role: item.role, content: sanitizeMemoryContent(item.content) }));
  return [
    { role: 'system', content: ai.systemPrompt || config.systemPrompt },
    ...safeHistory,
    buildUserMessage({ text, image })
  ];
}

export function validateGroqConfig() {
  const creds = getActiveGroqCredentials();
  const ai = getActiveAi();
  if (!creds?.apiKey) {
    validateStaticGroqConfig();
    return;
  }
  if (!ai.textPrimaryModel) throw new Error('Missing required setting: textPrimaryModel');
  if (!Number.isFinite(ai.groqTimeoutMs) || ai.groqTimeoutMs < 1000) {
    throw new Error('GROQ_TIMEOUT_MS must be at least 1000');
  }
  if (!Number.isFinite(ai.maxImageBytes) || ai.maxImageBytes < 1) {
    throw new Error('MAX_IMAGE_BYTES must be a positive integer');
  }
  if (!ai.textPrimaryModel || !ai.visionModel || !Array.isArray(ai.textFallbackModels)) {
    throw new Error('Text primary and vision model must be configured');
  }
}

async function runTextRoute({ text, history = [] }) {
  const route = classifyIncomingMessage({ image: false });
  const messages = makeMessages({ text, history });
  const failures = [];

  for (const modelId of route.candidates) {
    if (!(await isModelAvailable(modelId))) {
      console.warn(`[Router] Skipping ${modelId}; it is in cooldown or its quota is exhausted.`);
      failures.push(`${modelId}: unavailable until reset/cooldown`);
      continue;
    }

    try {
      const reply = await requestModelCompletion(modelId, messages);
      console.log(`[Router] Text request handled by ${modelId}${failures.length ? ' (fallback)' : ''}.`);
      return {
        reply,
        modelUsed: modelId,
        route: 'text',
        fallbackUsed: failures.length > 0,
        visionUnavailable: false
      };
    } catch (error) {
      if (!error.fallbackable) throw error;
      failures.push(`${modelId}: ${error.message}`);
      console.warn(`[Router] Failing over from ${modelId}: ${error.message}`);
    }
  }

  throw new Error(`No text model is currently available. ${failures.join(' | ')}`);
}

function makeVisionUnavailablePrompt(text) {
  const caption = String(text || '').trim();
  return [
    'An image was attached to this WhatsApp message, but the vision model is currently unavailable due to its quota or temporary capacity limit.',
    'You are receiving TEXT ONLY. The actual image was deliberately not sent to you. Never claim that you viewed, inspected, read, or understood the image.',
    'Tell the user briefly that image understanding is temporarily unavailable. If they supplied a caption or question, help only with that text and clearly state that your answer is based on the caption, not the image.',
    `User caption or question: ${caption || '[No caption was provided.]'}`
  ].join('\n\n');
}

export async function generateReply({ text, image, history = [] }) {
  validateGroqConfig();

  if (!image) {
    return runTextRoute({ text, history });
  }

  const route = classifyIncomingMessage({ image });
  const visionModel = route.primaryModel;
  let visionFailure = null;

  if (await isModelAvailable(visionModel)) {
    try {
      const messages = makeMessages({ text, image, history });
      const reply = await requestModelCompletion(visionModel, messages);
      console.log(`[Router] Image request handled by vision model ${visionModel}.`);
      return {
        reply,
        modelUsed: visionModel,
        route: 'vision',
        fallbackUsed: false,
        visionUnavailable: false
      };
    } catch (error) {
      if (!error.fallbackable) throw error;
      visionFailure = error.message;
      console.warn(`[Router] Vision unavailable on ${visionModel}: ${visionFailure}`);
    }
  } else {
    visionFailure = `${visionModel} is in cooldown or its quota is exhausted`;
    console.warn(`[Router] ${visionFailure}; image bytes will not be sent to a text model.`);
  }

  // Vision unavailable: use only a textual caption/question through the text fallback chain.
  const textFallback = await runTextRoute({
    text: makeVisionUnavailablePrompt(text),
    history
  });
  const notice = '📷 I cannot view the attached image right now because the vision model is unavailable. I have not sent the image to a text-only model.';
  return {
    ...textFallback,
    reply: `${notice}\n\n${textFallback.reply}`,
    route: 'vision-unavailable-caption-only',
    fallbackUsed: true,
    visionUnavailable: true,
    visionFailure
  };
}