import assert from 'node:assert/strict';
import { detectImageMimeType, encodeImageAsDataUrl } from '../src/image-utils.js';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const webp = Buffer.from('RIFF0000WEBP', 'ascii');

assert.equal(detectImageMimeType(jpeg), 'image/jpeg');
assert.equal(detectImageMimeType(png), 'image/png');
assert.equal(detectImageMimeType(webp), 'image/webp');
assert.equal(encodeImageAsDataUrl(jpeg).dataUrl, `data:image/jpeg;base64,${jpeg.toString('base64')}`);
assert.throws(() => detectImageMimeType(Buffer.from('not an image')), /Unsupported image format/i);
assert.throws(() => detectImageMimeType(Buffer.alloc(0)), /non-empty Buffer/i);

console.log('WhatsApp image encoding test passed.');