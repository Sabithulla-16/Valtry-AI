// In-memory model health tracker (ephemeral; zero disk or DB persistence)
const inMemoryHealth = {
  models: {}
};

function parseDurationMs(value) {
  if (!value) return 0;
  const text = String(value).trim();
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text) * 1000;
  const pattern = /(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)/gi;
  let total = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const amount = Number(match[1]);
    const factor = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2].toLowerCase()];
    total += amount * factor;
  }
  return total;
}

function nextUtcMidnight() {
  const next = new Date();
  next.setUTCHours(24, 0, 0, 5000);
  return next.getTime();
}

export function classifyModelLimit(headers, status, errorMessage = '') {
  const remainingRequestsHeader = headers?.get?.('x-ratelimit-remaining-requests');
  const remainingTokensHeader = headers?.get?.('x-ratelimit-remaining-tokens');
  const remainingRequests = remainingRequestsHeader == null ? Number.NaN : Number(remainingRequestsHeader);
  const remainingTokens = remainingTokensHeader == null ? Number.NaN : Number(remainingTokensHeader);
  const resetRequestsMs = parseDurationMs(headers?.get?.('x-ratelimit-reset-requests'));
  const resetTokensMs = parseDurationMs(headers?.get?.('x-ratelimit-reset-tokens'));
  const retryAfterMs = parseDurationMs(headers?.get?.('retry-after'));
  const message = String(errorMessage).toLowerCase();

  if (status === 404) {
    return {
      kind: 'model-not-found',
      until: Date.now() + 86400000,
      reason: 'Model does not exist or API key lacks access'
    };
  }

  if (status === 429) {
    const daily = remainingRequests === 0 || /requests? per day|daily (?:request|limit)|\brpd\b/.test(message);
    if (daily) {
      return {
        kind: 'daily-quota',
        until: resetRequestsMs > 0 ? Date.now() + resetRequestsMs : nextUtcMidnight(),
        reason: 'Daily model request quota exhausted'
      };
    }
    const cooldown = resetTokensMs || retryAfterMs || 30000;
    return {
      kind: 'rate-limit-cooldown',
      until: Date.now() + cooldown,
      reason: remainingTokens === 0 ? 'Model token rate limit reached' : 'Model rate limit reached'
    };
  }

  const retryMs = retryAfterMs || (status === 498 || status === 503 ? 60000 : 30000);
  return {
    kind: 'temporary-unavailable',
    until: Date.now() + retryMs,
    reason: status === 498 ? 'Flex-tier capacity unavailable' : `Temporary provider error HTTP ${status}`
  };
}

export async function isModelAvailable(modelId) {
  const model = inMemoryHealth.models[modelId];
  if (!model?.unavailableUntil) return true;
  if (Date.parse(model.unavailableUntil) > Date.now()) return false;
  delete inMemoryHealth.models[modelId];
  return true;
}

export async function markModelUnavailable(modelId, limit) {
  inMemoryHealth.models[modelId] = {
    ...(inMemoryHealth.models[modelId] || {}),
    unavailableUntil: new Date(limit.until).toISOString(),
    kind: limit.kind,
    reason: limit.reason,
    lastFailureAt: new Date().toISOString()
  };
}

export async function recordModelSuccess(modelId, headers) {
  const previous = inMemoryHealth.models[modelId] || {};
  inMemoryHealth.models[modelId] = {
    lastSuccessAt: new Date().toISOString(),
    lastFailureAt: previous.lastFailureAt || null,
    lastKnownRemainingRequests: headers?.get?.('x-ratelimit-remaining-requests') ?? null,
    lastKnownRemainingTokens: headers?.get?.('x-ratelimit-remaining-tokens') ?? null
  };
}

export async function getModelHealthSnapshot() {
  const snapshot = {};
  for (const [id, model] of Object.entries(inMemoryHealth.models)) {
    const unavailable = Boolean(model.unavailableUntil && Date.parse(model.unavailableUntil) > Date.now());
    snapshot[id] = { ...model, available: !unavailable };
  }
  return snapshot;
}
