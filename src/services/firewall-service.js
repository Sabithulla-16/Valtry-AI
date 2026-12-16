import { createHmac } from 'node:crypto';
import { config } from '../config.js';
import { isSupabaseEnabled } from '../supabase.js';
import { getContactsFromSupabase, upsertContactInSupabase } from './supabase-store.js';

// ==============================================================================
// RAM-ONLY ZERO-TRUST FIREWALL & REVERSE MAP
//
// NOTE: The chatHash -> JID reverse map lives strictly in RAM and is rebuilt
// from the client on every handshake. It is never written to disk or any database.
// After any server restart, RAM is empty until an authenticated client reconnects
// and delivers its locally stored contacts and whitelist via 'handshake'.
// ==============================================================================

const whitelist = new Set();
const blockList = new Set();
const chatHashToJidMap = new Map();

let firewallSettings = {
  dryRun: config.whatsappDryRun ?? true,
  model: config.textPrimaryModel || 'openai/gpt-oss-120b'
};

/**
 * Computes the HMAC-SHA256 chatHash for a WhatsApp JID.
 * Never write the JID or chatHash to disk.
 * @param {string} chatJid
 * @returns {string} 64-character hex hash
 */
export function computeChatHash(chatJid) {
  const key = process.env.CHAT_HASH_KEY || process.env.MEMORY_ID_HMAC_KEY || 'valtry-blind-relay-key';
  const jid = String(chatJid || '').trim().toLowerCase();
  return createHmac('sha256', key).update(jid, 'utf8').digest('hex');
}

/**
 * Atomically replaces the server's in-RAM whitelist, block list,
 * chatHash -> JID reverse map, and runtime settings.
 * Rebuilt from the client on every handshake.
 */
let activeOwnerUserId = null;

export function setActiveOwnerUserId(userId) {
  if (userId !== null && userId !== undefined) {
    activeOwnerUserId = Number(userId);
  }
}

export function getActiveOwnerUserId() {
  return activeOwnerUserId;
}

export async function hydrateFirewallFromSupabase(userId = null) {
  if (!isSupabaseEnabled()) return;
  try {
    const contacts = await getContactsFromSupabase(userId);
    if (userId !== null && userId !== undefined) {
      setActiveOwnerUserId(userId);
      whitelist.clear();
      blockList.clear();
      chatHashToJidMap.clear();
    }
    for (const c of contacts) {
      if (!c.chat_hash) continue;
      if (c.jid) chatHashToJidMap.set(String(c.chat_hash), String(c.jid));
      if (c.state === 'approved') {
        whitelist.add(String(c.chat_hash));
        blockList.delete(String(c.chat_hash));
      } else if (c.state === 'blocked') {
        blockList.add(String(c.chat_hash));
        whitelist.delete(String(c.chat_hash));
      }
    }
  } catch (err) {
    console.warn('[Firewall Supabase] Hydration error:', err.message);
  }
}

export function applyHandshake({
  whitelistHashes = [],
  blockHashes = [],
  contacts = [],
  settings = {}
} = {}) {
  const supabaseActive = isSupabaseEnabled();

  if (!supabaseActive) {
    whitelist.clear();
  }
  if (Array.isArray(whitelistHashes)) {
    for (const hash of whitelistHashes) {
      if (hash) {
        whitelist.add(String(hash));
        blockList.delete(String(hash));
      }
    }
  }

  if (!supabaseActive) {
    blockList.clear();
  }
  if (Array.isArray(blockHashes)) {
    for (const hash of blockHashes) {
      if (hash) {
        blockList.add(String(hash));
        whitelist.delete(String(hash));
      }
    }
  }

  if (!supabaseActive) {
    chatHashToJidMap.clear();
  }
  if (Array.isArray(contacts)) {
    for (const c of contacts) {
      if (c && c.chatHash && c.jid) {
        chatHashToJidMap.set(String(c.chatHash), String(c.jid));
      }
    }
  }

  if (settings) {
    if (settings.dryRun !== undefined) {
      firewallSettings.dryRun = Boolean(settings.dryRun);
    }
    if (settings.model) {
      firewallSettings.model = String(settings.model);
    }
  }

  return {
    whitelistedCount: whitelist.size,
    blockedCount: blockList.size,
    contactsCount: chatHashToJidMap.size,
    settings: { ...firewallSettings }
  };
}

export function isWhitelisted(chatHash) {
  if (!chatHash) return false;
  return whitelist.has(String(chatHash));
}

export function isBlocked(chatHash) {
  if (!chatHash) return false;
  return blockList.has(String(chatHash));
}

export function approveContact(chatHash, jid, userId = activeOwnerUserId) {
  if (!chatHash) return;
  const hashStr = String(chatHash);
  whitelist.add(hashStr);
  blockList.delete(hashStr);
  if (jid) {
    chatHashToJidMap.set(hashStr, String(jid));
  }
  upsertContactInSupabase({
    chatHash: hashStr,
    userId,
    jid: jid || chatHashToJidMap.get(hashStr) || null,
    state: 'approved'
  }).catch(() => {});
}

export function blockContact(chatHash, userId = activeOwnerUserId) {
  if (!chatHash) return;
  const hashStr = String(chatHash);
  whitelist.delete(hashStr);
  blockList.add(hashStr);
  upsertContactInSupabase({
    chatHash: hashStr,
    userId,
    jid: chatHashToJidMap.get(hashStr) || null,
    state: 'blocked'
  }).catch(() => {});
}

export function registerChat(chatHash, jid) {
  if (chatHash && jid) {
    chatHashToJidMap.set(String(chatHash), String(jid));
  }
}

export function getJidByChatHash(chatHash) {
  if (!chatHash) return null;
  return chatHashToJidMap.get(String(chatHash)) || null;
}

export function getFirewallSettings() {
  return { ...firewallSettings };
}

export function updateFirewallSettings(updates = {}) {
  if (updates.dryRun !== undefined) {
    firewallSettings.dryRun = Boolean(updates.dryRun);
  }
  if (updates.model) {
    firewallSettings.model = String(updates.model);
  }
  return { ...firewallSettings };
}

export function resetFirewallForTesting() {
  whitelist.clear();
  blockList.clear();
  chatHashToJidMap.clear();
  firewallSettings = {
    dryRun: config.whatsappDryRun ?? true,
    model: config.textPrimaryModel || 'openai/gpt-oss-120b'
  };
}
