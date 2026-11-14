import assert from 'node:assert/strict';
import { initializeDatabase, closeDatabase, queryOne } from '../src/database/database.js';
import {
  initializeRuntimeConfig,
  getRuntimeConfig,
  getAiConfig,
  getWhatsAppConfig,
  updateCategoryConfig,
  resetCategoryConfig,
  setProviderCredentials,
  getProviderCredentials
} from '../src/services/runtime-config-service.js';
import { getTextModelChain, getVisionModel, routeIncomingMessage } from '../src/model-registry.js';

console.log('Testing Runtime Configuration Management...');

closeDatabase();
await initializeDatabase(':memory:');
initializeRuntimeConfig();

// 1. Initial config retrieval
const initialConfig = getRuntimeConfig();
assert.ok(initialConfig.ai);
assert.ok(initialConfig.whatsapp);
assert.ok(initialConfig.response);
assert.ok(initialConfig.provider);
assert.equal(initialConfig.provider.masked, true, 'Provider credentials must be masked in public config');
assert.equal(initialConfig.provider.apiKey, undefined, 'API key must not be exposed');

// 2. Initial model chain
const initialChain = getTextModelChain();
assert.equal(initialChain[0], 'openai/gpt-oss-120b');

// 3. Update AI configuration
updateCategoryConfig('ai', {
  systemPrompt: 'You are a customized test assistant.',
  textPrimaryModel: 'llama-3.3-70b-versatile',
  textFallbackModels: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
  visionModel: 'qwen/qwen3.8-27b',
  maxHistoryMessages: 20
});

// Verify immediate runtime effect
const updatedAi = getAiConfig();
assert.equal(updatedAi.systemPrompt, 'You are a customized test assistant.');
assert.equal(updatedAi.textPrimaryModel, 'llama-3.3-70b-versatile');
assert.deepEqual(getTextModelChain(), ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b']);

const route = routeIncomingMessage({ image: false });
assert.equal(route.primaryModel, 'llama-3.3-70b-versatile');

// 4. Invalid configuration rejection
assert.throws(
  () => {
    updateCategoryConfig('ai', { maxHistoryMessages: -5 });
  },
  /maxHistoryMessages must be an integer between 1 and 100/
);

assert.throws(
  () => {
    updateCategoryConfig('ai', { groqTimeoutMs: 50 });
  },
  /groqTimeoutMs must be between 1000 and 300000 ms/
);

// 5. Encrypted provider credentials
setProviderCredentials('groq', {
  apiKey: 'gsk_test_api_key_1234567890abcdef',
  baseUrl: 'https://api.groq.com/openai/v1'
});

// Check database storage is encrypted
const credRow = queryOne('SELECT encrypted_data FROM provider_credentials WHERE provider = ?', ['groq']);
assert.ok(credRow.encrypted_data.includes('valtry-db-encrypted'));
assert.ok(!credRow.encrypted_data.includes('gsk_test_api_key_1234567890abcdef'), 'Raw key must not appear in encrypted payload');

// Decrypted retrieval
const creds = getProviderCredentials('groq');
assert.equal(creds.apiKey, 'gsk_test_api_key_1234567890abcdef');

// 6. Persistence across restarts
// Simulate restart by reinitializing runtime config from database
initializeRuntimeConfig();
const reloadedAi = getAiConfig();
assert.equal(reloadedAi.textPrimaryModel, 'llama-3.3-70b-versatile');
assert.equal(reloadedAi.maxHistoryMessages, 20);

// 7. Reset category config
resetCategoryConfig('ai');
const resetAi = getAiConfig();
assert.equal(resetAi.textPrimaryModel, 'openai/gpt-oss-120b');
assert.equal(getTextModelChain()[0], 'openai/gpt-oss-120b');

closeDatabase();
console.log('PASS: Runtime Configuration test completed successfully.');
