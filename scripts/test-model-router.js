import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { routeIncomingMessage, getTextModelChain } from '../src/model-registry.js';
import { classifyIncomingMessage } from '../src/model-router.js';
import { buildRequestBody } from '../src/ai-client.js';
import { classifyModelLimit } from '../src/model-health.js';

assert.equal(config.textPrimaryModel, 'openai/gpt-oss-120b');
assert.equal(config.visionModel, 'qwen/qwen3.8-27b');
assert.deepEqual(getTextModelChain(), [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b'
]);

const textRoute = classifyIncomingMessage({ image: false });
assert.equal(textRoute.type, 'text');
assert.equal(textRoute.primaryModel, 'openai/gpt-oss-120b');
assert.deepEqual(textRoute.candidates, getTextModelChain());

const visionRoute = routeIncomingMessage({ image: { dataUrl: 'data:image/jpeg;base64,AA==' } });
assert.equal(visionRoute.type, 'vision');
assert.deepEqual(visionRoute.candidates, ['qwen/qwen3.8-27b']);

const ossBody = buildRequestBody('openai/gpt-oss-120b', [{ role: 'user', content: 'hello' }]);
assert.equal(ossBody.reasoning_effort, 'low');
assert.equal(ossBody.reasoning_format, 'hidden');
const qwenBody = buildRequestBody('qwen/qwen3.8-27b', [{ role: 'user', content: 'hello' }]);
assert.equal(qwenBody.reasoning_effort, 'none');
assert.equal(qwenBody.reasoning_format, 'hidden');

const daily = classifyModelLimit(new Headers({
  'x-ratelimit-remaining-requests': '0',
  'x-ratelimit-reset-requests': '8h30m'
}), 429, 'rate limit exceeded');
assert.equal(daily.kind, 'daily-quota');
assert.ok(daily.until > Date.now() + 8 * 60 * 60 * 1000 - 1000);

const tokenLimit = classifyModelLimit(new Headers({
  'x-ratelimit-remaining-requests': '20',
  'x-ratelimit-remaining-tokens': '0',
  'x-ratelimit-reset-tokens': '12s'
}), 429, 'token rate limit');
assert.equal(tokenLimit.kind, 'rate-limit-cooldown');
assert.ok(tokenLimit.until > Date.now() + 11000);

const missingHeaders429 = classifyModelLimit(new Headers(), 429, 'too many requests');
assert.equal(missingHeaders429.kind, 'rate-limit-cooldown');

const overload = classifyModelLimit(new Headers(), 503, 'over capacity');
assert.equal(overload.kind, 'temporary-unavailable');
assert.ok(overload.until > Date.now());

console.log('Automatic model router and quota classification test passed.');