import assert from 'node:assert/strict';
import { buildUserMessage } from '../src/ai-client.js';
import { config } from '../src/config.js';
import { downloadMediaMessage } from '@whiskeysockets/baileys';

assert.equal(config.visionModel, 'qwen/qwen3.8-27b');
assert.equal(config.textPrimaryModel, 'openai/gpt-oss-120b');
assert.equal(config.maxImageBytes, 12000000);
assert.equal(typeof downloadMediaMessage, 'function');

const imageBytes = Buffer.from('small-test-image');
const dataUrl = `data:image/jpeg;base64,${imageBytes.toString('base64')}`;

const textMessage = buildUserMessage({ text: 'Hello OSS' });
assert.deepEqual(textMessage, { role: 'user', content: 'Hello OSS' });

const imageMessage = buildUserMessage({
  text: 'What is in this picture?',
  image: { dataUrl }
});
assert.equal(imageMessage.role, 'user');
assert.equal(imageMessage.content[0].text, 'What is in this picture?');
assert.equal(imageMessage.content[1].type, 'image_url');
assert.equal(imageMessage.content[1].image_url.url, dataUrl);

const imageOnlyMessage = buildUserMessage({ image: { dataUrl } });
assert.match(imageOnlyMessage.content[0].text, /analyze the attached image/i);
assert.throws(() => buildUserMessage({ text: 'bad image', image: { dataUrl: 'file://bad' } }), /valid JPEG, PNG, or WebP/i);

console.log('Qwen vision payload test passed.');