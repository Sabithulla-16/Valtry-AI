import Dexie from 'dexie';

export const db = new Dexie('ValtryBlindRelayDB');

// Minimal local zero-trust database
// contacts: (chatHash, jid, state: approved|blocked|pending)
// pending: (id, from, body, ts)
// settings: (key, value)
db.version(1).stores({
  contacts: '&chatHash, jid, state',
  pending: '&id, from, body, ts, chatHash',
  settings: '&key'
});

// Version 2: Client-side Encrypted Vault
// messages: (id, chatHash, role, ciphertext, iv, ts, model?)
// keys: (id, wrappedKey, iv)
// media: (id, chatHash, ciphertext, iv, ts)
db.version(2).stores({
  contacts: '&chatHash, jid, state',
  pending: '&id, from, body, ts, chatHash',
  settings: '&key',
  messages: '&id, chatHash, role, ts, model',
  keys: '&id',
  media: '&id, chatHash, ts'
});

export async function getSetting(key, defaultValue = null) {
  try {
    const item = await db.settings.get(key);
    return item ? item.value : defaultValue;
  } catch {
    return defaultValue;
  }
}

export async function setSetting(key, value) {
  try {
    await db.settings.put({ key, value });
  } catch (err) {
    console.warn('[Dexie] Failed to set setting:', err);
  }
}

/**
 * Reconstructs the handshake payload from Dexie state.
 * Emitted to server on every connect AND reconnect.
 */
export async function getHandshakePayload() {
  try {
    const allContacts = await db.contacts.toArray();
    const whitelistHashes = allContacts
      .filter((c) => c.state === 'approved')
      .map((c) => c.chatHash);
    const blockHashes = allContacts
      .filter((c) => c.state === 'blocked')
      .map((c) => c.chatHash);
    const contacts = allContacts
      .filter((c) => c.chatHash && c.jid)
      .map((c) => ({
        chatHash: c.chatHash,
        jid: c.jid
      }));

    const dryRun = await getSetting('dryRun', false);
    const model = await getSetting('model', 'openai/gpt-oss-120b');

    return {
      whitelistHashes,
      blockHashes,
      contacts,
      settings: {
        dryRun: Boolean(dryRun),
        model: String(model)
      }
    };
  } catch (err) {
    console.warn('[Dexie] Error building handshake payload:', err);
    return {
      whitelistHashes: [],
      blockHashes: [],
      contacts: [],
      settings: { dryRun: false, model: 'openai/gpt-oss-120b' }
    };
  }
}
