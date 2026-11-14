import assert from 'node:assert/strict';
import { formatWhatsAppReply } from '../src/response-formatter.js';

const raw = [
  '### Quick guide',
  '',
  '**Hello there!**',
  '- First item',
  '- Second item',
  '[Docs](https://example.com/docs)',
  '```javascript',
  'const label = "**keep this**";',
  '```',
  '<|im_end|>'
].join('\n');

const actual = formatWhatsAppReply(raw);
const expected = [
  '*Quick guide*',
  '',
  '*Hello there!*',
  '• First item',
  '• Second item',
  'Docs — https://example.com/docs',
  '```',
  'const label = "**keep this**";',
  '```'
].join('\n');

assert.equal(actual, expected);
assert.throws(() => formatWhatsAppReply('   '), /empty/i);
assert.throws(() => formatWhatsAppReply(null), /string/i);
console.log('Response formatter test passed.');