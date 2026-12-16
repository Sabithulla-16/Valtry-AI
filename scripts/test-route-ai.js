import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../src/config.js';
import { routeAI } from '../src/model-router.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('Testing stateless routeAI unit tests...');

// 1. Verify router module imports nothing from any storage module
const routerSourcePath = path.resolve(__dirname, '../src/model-router.js');
const routerSource = readFileSync(routerSourcePath, 'utf8');

const forbiddenStoragePatterns = [
  /from\s+['"][^'"]*database[^'"]*['"]/,
  /from\s+['"][^'"]*sqlite[^'"]*['"]/,
  /from\s+['"][^'"]*memory-store[^'"]*['"]/,
  /from\s+['"][^'"]*crypto-store[^'"]*['"]/
];

for (const pattern of forbiddenStoragePatterns) {
  assert.equal(
    pattern.test(routerSource),
    false,
    `Router must not import from storage modules matching: ${pattern}`
  );
}
console.log('PASS: Router module imports no storage modules.');

// Save original fetch
const originalFetch = globalThis.fetch;

try {
  // Test 1: Plain messages array without media -> primary model success
  {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ url, model: body.model, messages: body.messages });
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'Hello! I am Valtry AI.' } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const messages = [
      { role: 'system', content: 'You are Valtry AI' },
      { role: 'user', content: 'Hello there' }
    ];

    const result = await routeAI({ messages, hasMedia: false });
    assert.equal(result.text, 'Hello! I am Valtry AI.');
    assert.equal(result.model, config.textPrimaryModel);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].model, config.textPrimaryModel);
    assert.deepEqual(calls[0].messages, messages);
    console.log('PASS: Primary text model routing returns { text, model }');
  }

  // Test 2: Groq returns 429 on primary model -> fallback cascade succeeds
  {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ model: body.model });
      if (body.model === config.textPrimaryModel) {
        return new Response(JSON.stringify({
          error: { message: 'Rate limit exceeded' }
        }), { status: 429, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'Fallback model response' } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const messages = [{ role: 'user', content: 'Test prompt' }];
    const result = await routeAI({ messages, hasMedia: false });
    assert.equal(result.text, 'Fallback model response');
    assert.equal(result.model, config.textFallbackModels[0]);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].model, config.textPrimaryModel);
    assert.equal(calls[1].model, config.textFallbackModels[0]);
    console.log('PASS: 429 failover cascade succeeds to secondary model');
  }

  // Test 3: Groq returns 500 on primary model -> fallback cascade succeeds
  {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ model: body.model });
      if (body.model === config.textPrimaryModel) {
        return new Response('Internal Server Error', { status: 500 });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'Recovered from 500 via fallback' } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const messages = [{ role: 'user', content: 'Test 500 prompt' }];
    const result = await routeAI({ messages, hasMedia: false });
    assert.equal(result.text, 'Recovered from 500 via fallback');
    assert.equal(result.model, config.textFallbackModels[0]);
    assert.equal(calls.length, 2);
    console.log('PASS: 500 failover cascade succeeds');
  }

  // Test 4: Vision routing with hasMedia: true -> routes to vision model with base64 data URL
  {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ model: body.model, messages: body.messages });
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'I see a golden retriever.' } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Describe what you see' },
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' } }
        ]
      }
    ];

    const result = await routeAI({ messages, hasMedia: true });
    assert.equal(result.text, 'I see a golden retriever.');
    assert.equal(result.model, config.visionModel);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].model, config.visionModel);
    console.log('PASS: Vision model routing with caller-supplied base64 image');
  }

  // Test 5: Vision model fails with 429 -> cascades to text models
  {
    const calls = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ model: body.model, messages: body.messages });
      if (body.model === config.visionModel) {
        return new Response(JSON.stringify({
          error: { message: 'Vision quota exceeded' }
        }), { status: 429, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'Text-only answer based on caption' } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };

    const messages = [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Can you read the text in this invoice?' },
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,/9j/fake' } }
        ]
      }
    ];

    const result = await routeAI({ messages, hasMedia: true });
    assert.ok(result.text.includes('I cannot view the attached image'));
    assert.ok(result.text.includes('Text-only answer based on caption'));
    assert.equal(result.model, config.textPrimaryModel);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].model, config.visionModel);
    assert.equal(calls[1].model, config.textPrimaryModel);
    // Ensure image_url was stripped for text model fallback
    assert.equal(typeof calls[1].messages[0].content, 'string');
    console.log('PASS: Vision failure cascades to text model with image stripped');
  }

} finally {
  globalThis.fetch = originalFetch;
}

console.log('\nALL routeAI unit tests PASSED successfully.');
