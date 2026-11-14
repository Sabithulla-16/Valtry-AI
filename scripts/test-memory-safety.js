import assert from 'node:assert/strict';
import { sanitizeMemoryContent } from '../src/memory-store.js';

const base64 = Buffer.from('this is test image data').toString('base64');
const dataUrl = `data:image/jpeg;base64,${base64}`;
const sanitized = sanitizeMemoryContent(`Please inspect this ${dataUrl} image`);

assert.match(sanitized, /image data omitted from conversation memory/i);
assert.ok(!sanitized.includes(base64));
assert.equal(
  sanitizeMemoryContent('What is in this picture? [Image attached]'),
  'What is in this picture? [Image attached]'
);

console.log('Conversation image-memory safety test passed.');