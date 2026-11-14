import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

const HEALTH_FILE = path.resolve(config.modelHealthFile);
let state;
let loadPromise;
let writeQueue = Promise.resolve();
let writeSequence = 0;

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

async function ensureLoaded() {
  if (state) return state;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const parsed = JSON.parse(await readFile(HEALTH_FILE, 'utf8'));
      state = parsed && typeof parsed.models === 'object' ? parsed : { version: 1, models: {} };
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error(`Could not load model health: ${error.message}`);
      state = { version: 1, models: {} };
    }
    return state;
  })();
  try {
    return await loadPromise;
  } catch (error) {
    loadPromise = undefined;
    throw error;
  }
}

async function persist() {
  await ensureLoaded();
  const operation = writeQueue.catch(() => {}).then(async () => {
    await mkdir(path.dirname(HEALTH_FILE), { recursive: true });
    const tempFile = `${HEALTH_FILE}.${process.pid}.${++writeSequence}.tmp`;
    await writeFile(tempFile, JSON.stringify(state, null, 2), 'utf8');
    await rename(tempFile, HEALTH_FILE);
  });
  writeQueue = operation;
  return operation;
}

export async function isModelAvailable(modelId) {
  await ensureLoaded();
  const model = state.models[modelId];
  if (!model?.unavailableUntil) return true;
  if (Date.parse(model.unavailableUntil) > Date.now()) return false;
  delete state.models[modelId];
  await persist();
  return true;
}

export async function markModelUnavailable(modelId, limit) {
  await ensureLoaded();
  state.models[modelId] = {
    ...(state.models[modelId] || {}),
    unavailableUntil: new Date(limit.until).toISOString(),
    kind: limit.kind,
    reason: limit.reason,
    lastFailureAt: new Date().toISOString()
  };
  await persist();
}

export async function recordModelSuccess(modelId, headers) {
  await ensureLoaded();
  const previous = state.models[modelId] || {};
  state.models[modelId] = {
    lastSuccessAt: new Date().toISOString(),
    lastFailureAt: previous.lastFailureAt || null,
    lastKnownRemainingRequests: headers?.get?.('x-ratelimit-remaining-requests') ?? null,
    lastKnownRemainingTokens: headers?.get?.('x-ratelimit-remaining-tokens') ?? null
  };
  await persist();
}

export async function getModelHealthSnapshot() {
  await ensureLoaded();
  const snapshot = {};
  for (const [id, model] of Object.entries(state.models)) {
    const unavailable = Boolean(model.unavailableUntil && Date.parse(model.unavailableUntil) > Date.now());
    snapshot[id] = { ...model, available: !unavailable };
  }
  return snapshot;
}