import { config, validateGroqConfig as validateStaticGroqConfig } from './config.js';
import { routeAI, buildRequestBody } from './model-router.js';
import { getAiConfig, getProviderCredentials } from './services/runtime-config-service.js';

const SUPPORTED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function buildUserMessage({ text, image } = {}) {
  const prompt = String(text || '').trim() ||
    (image ? 'Please analyze the attached image. Describe what is visible and read any legible text.' : '');
  if (!prompt) throw new Error('A text prompt or image is required.');
  if (!image) return { role: 'user', content: prompt };

  if (typeof image.dataUrl !== 'string') throw new TypeError('Image data URL is required.');
  const match = image.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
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

export function validateGroqConfig() {
  validateStaticGroqConfig();
}

/**
 * Convenience wrapper around routeAI for compatibility with existing WhatsApp handler
 */
export async function generateReply({ text, image, history = [] }) {
  const ai = getAiConfig();
  const systemPrompt = ai.systemPrompt || config.systemPrompt;

  const messages = [
    { role: 'system', content: systemPrompt }
  ];

  if (Array.isArray(history)) {
    for (const h of history) {
      if (h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string') {
        messages.push({ role: h.role, content: h.content });
      }
    }
  }

  messages.push(buildUserMessage({ text, image }));

  const result = await routeAI({
    messages,
    hasMedia: Boolean(image)
  });

  return {
    reply: result.text,
    modelUsed: result.model,
    fallbackUsed: false,
    route: image ? 'vision' : 'text'
  };
}

export { routeAI, buildRequestBody };
