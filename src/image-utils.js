const signatures = [
  { mimeType: 'image/jpeg', matches: (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  { mimeType: 'image/png', matches: (buffer) => buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mimeType: 'image/webp', matches: (buffer) => buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP' }
];

export function detectImageMimeType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new TypeError('Image must be a non-empty Buffer.');
  }

  const match = signatures.find((signature) => signature.matches(buffer));
  if (!match) {
    throw new Error('Unsupported image format. Please send a JPEG, PNG, or WebP image.');
  }
  return match.mimeType;
}

export function encodeImageAsDataUrl(buffer) {
  const mimeType = detectImageMimeType(buffer);
  return {
    mimeType,
    dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`
  };
}

export function sanitizeMemoryContent(value) {
  return String(value ?? '').replace(
    /data:image\/(?:jpeg|jpg|png|webp|gif|bmp|tiff);base64,[A-Za-z0-9+/=\r\n]+/gi,
    '[image data omitted]'
  );
}
