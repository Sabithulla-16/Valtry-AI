import { config as envConfig } from '../config.js';
import { normalizeJid, isAllowedChat } from '../message-filter.js';

export function extractPhoneNumberFromJid(jid) {
  if (!jid) return null;
  const normalized = normalizeJid(jid);
  const user = normalized.split('@')[0];
  const digitsOnly = user.replace(/:\d+$/, '');
  return /^\d{7,16}$/.test(digitsOnly) ? digitsOnly : null;
}

export function migrateEnvAllowlist() {
  return { migrated: true, count: 0 };
}

export function checkContactAuthorization({ primaryJid, alternateJid }) {
  // If no allowedChatIds are configured, deny all non-self incoming chats
  if (!envConfig.allowedChatIds || envConfig.allowedChatIds.size === 0) {
    return { authorized: false, status: 'DENIED' };
  }

  const authorized = isAllowedChat(
    [primaryJid, alternateJid].filter(Boolean),
    envConfig.allowedChatIds,
    envConfig.allowedChatIdsAreHashed
  );

  return {
    authorized,
    status: authorized ? 'APPROVED' : 'DENIED'
  };
}

export function safeDecryptContactMetadata() {
  return {
    phoneNumber: null,
    pushName: null,
    primaryJidMasked: null
  };
}
