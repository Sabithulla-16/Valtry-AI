import { config } from './config.js';
import { getAiConfig } from './services/runtime-config-service.js';

function getActiveAi() {
  try {
    return getAiConfig();
  } catch {
    return config;
  }
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export function getTextModelChain() {
  const ai = getActiveAi();
  return unique([ai.textPrimaryModel, ...(ai.textFallbackModels || [])]);
}

export function getVisionModel() {
  return getActiveAi().visionModel;
}

export function routeIncomingMessage({ image } = {}) {
  const visionModel = getVisionModel();
  const textPrimary = getActiveAi().textPrimaryModel;

  if (image) {
    return {
      type: 'vision',
      primaryModel: visionModel,
      candidates: [visionModel]
    };
  }

  return {
    type: 'text',
    primaryModel: textPrimary,
    candidates: getTextModelChain()
  };
}

export const MODEL_REGISTRY = new Proxy({}, {
  get(_target, prop) {
    const ai = getActiveAi();
    if (prop === ai.textPrimaryModel) {
      return { id: ai.textPrimaryModel, capabilities: ['text'], role: 'primary-text' };
    }
    if (prop === ai.visionModel) {
      return { id: ai.visionModel, capabilities: ['text', 'image'], role: 'vision' };
    }
    const idx = (ai.textFallbackModels || []).indexOf(prop);
    if (idx !== -1) {
      return {
        id: prop,
        capabilities: prop === ai.visionModel ? ['text', 'image'] : ['text'],
        role: 'text-fallback',
        priority: idx + 1
      };
    }
    return undefined;
  }
});
