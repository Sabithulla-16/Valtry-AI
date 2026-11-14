function formatPlainText(text) {
  return text
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm, '*$1*')
    .replace(/\*\*([^\n]+?)\*\*/g, '*$1*')
    .replace(/__([^_\n]+?)__/g, '*$1*')
    .replace(/~~([^~\n]+?)~~/g, '~$1~')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1 — $2')
    .replace(/^[ \t]*[-*+][ \t]+/gm, '• ')
    .replace(/^[ \t]*>[ \t]?/gm, '│ ')
    .replace(/^[ \t]*(?:-{3,}|_{3,}|\*{3,})[ \t]*$/gm, '');
}

/**
 * Cleans model artifacts and converts common Markdown into WhatsApp-friendly text.
 * Code blocks are preserved so code remains copyable and readable.
 */
export function formatWhatsAppReply(raw) {
  if (typeof raw !== 'string') {
    throw new TypeError('AI response must be a string.');
  }

  let text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\u200B\u2060\uFEFF]/g, '')
    .replace(/[\u00A0\u202F]/g, ' ')
    .replace(/<\|[^|>]{1,100}\|>/g, '')
    .replace(/^\s*(?:assistant|final|response)\s*:\s*/i, '')
    .trim();

  if (!text) {
    throw new Error('AI response is empty after cleaning.');
  }

  // Process text outside fenced code blocks; do not alter code contents.
  const fencePattern = /```[\s\S]*?```/g;
  let formatted = '';
  let cursor = 0;
  let match;

  while ((match = fencePattern.exec(text)) !== null) {
    formatted += formatPlainText(text.slice(cursor, match.index));
    const codeBlock = match[0].replace(/^```([a-zA-Z0-9_+.-]+)[ \t]*(?=\r?\n)/, '```');
    formatted += codeBlock;
    cursor = fencePattern.lastIndex;
  }

  const remaining = text.slice(cursor);
  const unmatchedFence = remaining.indexOf('```');
  if (unmatchedFence >= 0) {
    formatted += formatPlainText(remaining.slice(0, unmatchedFence));
    formatted += remaining.slice(unmatchedFence);
    const fenceCount = (formatted.match(/```/g) || []).length;
    if (fenceCount % 2 === 1) formatted += '\n```';
  } else {
    formatted += formatPlainText(remaining);
  }

  formatted = formatted
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!formatted) {
    throw new Error('AI response is empty after formatting.');
  }

  return formatted;
}