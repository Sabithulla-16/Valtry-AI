import { getPseudonymousId } from './security/crypto-store.js';

export function normalizeJid(value) {
  const jid = String(value || '').trim().toLowerCase();
  const separator = jid.lastIndexOf('@');
  if (separator <= 0) return '';
  const user = jid.slice(0, separator).split(':')[0];
  const server = jid.slice(separator + 1);
  return user && server ? user + '@' + server : '';
}

export function getHashedChatId(value) {
  const jid = normalizeJid(value);
  return jid ? getPseudonymousId('chat', jid) : '';
}

export function isAllowedChat(chatIds, allowedChatIds, allowedIdsAreHashed = false) {
  const candidates = (Array.isArray(chatIds) ? chatIds : [chatIds])
    .map(getHashedChatId)
    .filter(Boolean);

  const allowed = new Set([...allowedChatIds].map((item) => {
    const value = String(item || '').trim();
    if (allowedIdsAreHashed) return /^chat_[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : '';
    return getHashedChatId(value);
  }).filter(Boolean));

  return candidates.some((id) => allowed.has(id));
}

function getMessageTimestampMs(message) {
  const value = message?.messageTimestamp;
  const seconds = typeof value?.toNumber === 'function' ? value.toNumber() : Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
}

export function shouldProcessWhatsAppUpsert({
  type,
  message,
  connectedAtMs = 0,
  allowedChatIds = new Set(),
  allowedChatIdsAreHashed = false,
  discoveryMode = false
}) {
  if (!message?.key || message.key.fromMe) return false;
  if (type === 'notify') return true;
  if (type !== 'append') return false;

  const messageTime = getMessageTimestampMs(message);
  if (!messageTime || !connectedAtMs) return false;
  const fresh = messageTime >= connectedAtMs - 2 * 60 * 1000 &&
    messageTime <= Date.now() + 60 * 1000;
  if (!fresh) return false;

  const remoteJid = String(message.key.remoteJid || '').toLowerCase();
  if (remoteJid === 'status@broadcast' || remoteJid.endsWith('@broadcast') || remoteJid.endsWith('@newsletter')) {
    return false;
  }
  if (discoveryMode) return !remoteJid.endsWith('@g.us');

  return isAllowedChat(
    [message.key.remoteJid, message.key.remoteJidAlt],
    allowedChatIds,
    allowedChatIdsAreHashed
  );
}
