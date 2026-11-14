import { config as envConfig } from '../config.js';
import { execute, queryAll, queryOne, transaction } from '../database/database.js';
import { getHashedChatId, normalizeJid } from '../message-filter.js';
import {
  encryptDatabasePayload,
  decryptDatabasePayload
} from '../security/crypto-store.js';
import { emitSocketEvent } from '../realtime/socket-events.js';
import { recordAuditLog } from './audit-service.js';

export function extractPhoneNumberFromJid(jid) {
  if (!jid) return null;
  const normalized = normalizeJid(jid);
  const user = normalized.split('@')[0];
  // If user part consists of digits and optional colon device
  const digitsOnly = user.replace(/:\d+$/, '');
  return /^\d{7,16}$/.test(digitsOnly) ? digitsOnly : null;
}

export function migrateEnvAllowlist() {
  const migratedState = queryOne('SELECT value FROM system_state WHERE key = ?', ['env_allowlist_migrated']);
  if (migratedState?.value === '1') {
    return { migrated: false, count: 0, reason: 'Already migrated' };
  }

  let count = 0;
  const now = new Date().toISOString();

  transaction((db) => {
    const insertContact = db.prepare(`
      INSERT OR IGNORE INTO contacts 
      (contact_id, status, encrypted_metadata, first_detected_at, last_seen_at, approved_at, source)
      VALUES (?, 'APPROVED', NULL, ?, ?, ?, 'env_migration')
    `);

    const insertAlias = db.prepare(`
      INSERT OR IGNORE INTO contact_aliases (contact_id, alias_chat_id)
      VALUES (?, ?)
    `);

    for (const rawId of envConfig.allowedChatIds) {
      const candidate = String(rawId || '').trim();
      let hmacId = candidate;
      if (!/^chat_[a-f0-9]{64}$/i.test(candidate)) {
        hmacId = getHashedChatId(candidate);
      }
      if (hmacId) {
        const res = insertContact.run(hmacId, now, now, now);
        insertAlias.run(hmacId, hmacId);
        if (res.changes > 0) count += 1;
      }
    }

    db.prepare(`
      INSERT INTO system_state (key, value, updated_at)
      VALUES ('env_allowlist_migrated', '1', ?)
      ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = excluded.updated_at
    `).run(now);
  });

  console.log(`[Contacts] One-time allowlist migration completed: ${count} contacts imported as APPROVED.`);
  return { migrated: true, count };
}

export function safeDecryptContactMetadata(encryptedText) {
  if (!encryptedText) {
    return {
      phoneNumber: null,
      pushName: null,
      primaryJidMasked: null
    };
  }

  try {
    const envelope = JSON.parse(encryptedText);
    const data = decryptDatabasePayload('contact-metadata', envelope);
    return {
      phoneNumber: data.phoneNumber || null,
      pushName: data.pushName || null,
      primaryJidMasked: data.primaryJid ? data.primaryJid.replace(/^(\d{2,4})\d+(\d{3}@.+)$/, '$1***$2') : null
    };
  } catch {
    return {
      phoneNumber: null,
      pushName: null,
      primaryJidMasked: null
    };
  }
}

export function checkContactAuthorization({ primaryJid, alternateJid, pushName }) {
  const normPrimary = normalizeJid(primaryJid);
  const normAlt = normalizeJid(alternateJid);

  const primaryHmac = normPrimary ? getHashedChatId(normPrimary) : null;
  const altHmac = normAlt ? getHashedChatId(normAlt) : null;

  if (!primaryHmac && !altHmac) {
    return { authorized: false, status: 'REJECTED', reason: 'Invalid or missing sender JID' };
  }

  const searchIds = [primaryHmac, altHmac].filter(Boolean);
  const placeholders = searchIds.map(() => '?').join(',');

  const contact = queryOne(
    `SELECT c.* 
     FROM contacts c
     LEFT JOIN contact_aliases a ON c.contact_id = a.contact_id
     WHERE c.contact_id IN (${placeholders}) OR a.alias_chat_id IN (${placeholders})
     LIMIT 1`,
    [...searchIds, ...searchIds]
  );

  const now = new Date().toISOString();
  const phone = extractPhoneNumberFromJid(normPrimary) || extractPhoneNumberFromJid(normAlt);

  if (contact) {
    // Update last seen and aliases
    transaction((db) => {
      db.prepare('UPDATE contacts SET last_seen_at = ? WHERE id = ?').run(now, contact.id);

      const insertAlias = db.prepare('INSERT OR IGNORE INTO contact_aliases (contact_id, alias_chat_id) VALUES (?, ?)');
      if (primaryHmac) insertAlias.run(contact.contact_id, primaryHmac);
      if (altHmac) insertAlias.run(contact.contact_id, altHmac);

      // If pushName or phone is newly provided, update encrypted metadata
      if ((pushName || phone) && !contact.encrypted_metadata) {
        const metadataEnvelope = encryptDatabasePayload('contact-metadata', {
          primaryJid: normPrimary,
          alternateJid: normAlt,
          phoneNumber: phone,
          pushName: pushName || null
        });
        db.prepare('UPDATE contacts SET encrypted_metadata = ? WHERE id = ?').run(
          JSON.stringify(metadataEnvelope),
          contact.id
        );
      }
    });

    const isApproved = contact.status === 'APPROVED';
    return {
      authorized: isApproved,
      status: contact.status,
      contactId: contact.contact_id
    };
  }

  // Unknown sender: create new PENDING contact
  const masterHmac = primaryHmac || altHmac;
  const metadataEnvelope = encryptDatabasePayload('contact-metadata', {
    primaryJid: normPrimary,
    alternateJid: normAlt,
    phoneNumber: phone,
    pushName: pushName || null
  });

  transaction((db) => {
    db.prepare(`
      INSERT INTO contacts (contact_id, status, encrypted_metadata, first_detected_at, last_seen_at, source)
      VALUES (?, 'PENDING', ?, ?, ?, 'auto')
    `).run(masterHmac, JSON.stringify(metadataEnvelope), now, now);

    const insertAlias = db.prepare('INSERT OR IGNORE INTO contact_aliases (contact_id, alias_chat_id) VALUES (?, ?)');
    if (primaryHmac) insertAlias.run(masterHmac, primaryHmac);
    if (altHmac) insertAlias.run(masterHmac, altHmac);
  });

  const safeEventData = {
    contactId: masterHmac,
    status: 'PENDING',
    pushName: pushName || null,
    phoneNumberMasked: phone ? phone.replace(/^(\d{2,4})\d+(\d{3})$/, '$1***$2') : null,
    firstDetectedAt: now
  };

  emitSocketEvent('contact.detected', safeEventData);
  emitSocketEvent('contact.pending', safeEventData);

  return {
    authorized: false,
    status: 'PENDING',
    contactId: masterHmac
  };
}

export function getContacts({ status, search, limit = 50, offset = 0 } = {}) {
  let sql = 'SELECT * FROM contacts WHERE 1=1';
  const params = [];

  if (status) {
    sql += ' AND status = ?';
    params.push(status.toUpperCase());
  }

  sql += ' ORDER BY last_seen_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  const rows = queryAll(sql, params);
  const total = queryOne(
    `SELECT COUNT(*) as count FROM contacts WHERE 1=1${status ? ' AND status = ?' : ''}`,
    status ? [status.toUpperCase()] : []
  )?.count || 0;

  const items = rows.map((r) => {
    const meta = safeDecryptContactMetadata(r.encrypted_metadata);
    return {
      id: r.id,
      contactId: r.contact_id,
      status: r.status,
      pushName: meta.pushName,
      phoneNumber: meta.phoneNumber,
      firstDetectedAt: r.first_detected_at,
      lastSeenAt: r.last_seen_at,
      approvedAt: r.approved_at,
      rejectedAt: r.rejected_at,
      revokedAt: r.revoked_at,
      source: r.source
    };
  });

  if (search) {
    const term = search.toLowerCase();
    return {
      total: items.filter((i) =>
        (i.pushName && i.pushName.toLowerCase().includes(term)) ||
        (i.phoneNumber && i.phoneNumber.includes(term)) ||
        i.contactId.toLowerCase().includes(term)
      ).length,
      limit,
      offset,
      items: items.filter((i) =>
        (i.pushName && i.pushName.toLowerCase().includes(term)) ||
        (i.phoneNumber && i.phoneNumber.includes(term)) ||
        i.contactId.toLowerCase().includes(term)
      )
    };
  }

  return {
    total,
    limit,
    offset,
    items
  };
}

export function getContactById(contactId) {
  const row = queryOne('SELECT * FROM contacts WHERE contact_id = ?', [contactId]);
  if (!row) return null;
  const meta = safeDecryptContactMetadata(row.encrypted_metadata);
  return {
    id: row.id,
    contactId: row.contact_id,
    status: row.status,
    pushName: meta.pushName,
    phoneNumber: meta.phoneNumber,
    firstDetectedAt: row.first_detected_at,
    lastSeenAt: row.last_seen_at,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    revokedAt: row.revoked_at,
    source: row.source
  };
}

export function approveContact(contactId, { actor = 'admin', ipAddress = null } = {}) {
  const contact = queryOne('SELECT * FROM contacts WHERE contact_id = ?', [contactId]);
  if (!contact) throw new Error('Contact not found');

  const now = new Date().toISOString();
  execute('UPDATE contacts SET status = ?, approved_at = ? WHERE contact_id = ?', ['APPROVED', now, contactId]);

  recordAuditLog({
    action: 'contact.approve',
    actor,
    details: { contactId },
    ipAddress
  });

  emitSocketEvent('contact.approved', { contactId, status: 'APPROVED', approvedAt: now });
  return getContactById(contactId);
}

export function rejectContact(contactId, { actor = 'admin', ipAddress = null } = {}) {
  const contact = queryOne('SELECT * FROM contacts WHERE contact_id = ?', [contactId]);
  if (!contact) throw new Error('Contact not found');

  const now = new Date().toISOString();
  execute('UPDATE contacts SET status = ?, rejected_at = ? WHERE contact_id = ?', ['REJECTED', now, contactId]);

  recordAuditLog({
    action: 'contact.reject',
    actor,
    details: { contactId },
    ipAddress
  });

  emitSocketEvent('contact.rejected', { contactId, status: 'REJECTED', rejectedAt: now });
  return getContactById(contactId);
}

export function revokeContact(contactId, { actor = 'admin', ipAddress = null } = {}) {
  const contact = queryOne('SELECT * FROM contacts WHERE contact_id = ?', [contactId]);
  if (!contact) throw new Error('Contact not found');

  const now = new Date().toISOString();
  execute('UPDATE contacts SET status = ?, revoked_at = ? WHERE contact_id = ?', ['REVOKED', now, contactId]);

  recordAuditLog({
    action: 'contact.revoke',
    actor,
    details: { contactId },
    ipAddress
  });

  emitSocketEvent('contact.revoked', { contactId, status: 'REVOKED', revokedAt: now });
  return getContactById(contactId);
}

export function manualAddContact({ identifier, pushName }, { actor = 'admin', ipAddress = null } = {}) {
  const cleanId = String(identifier || '').trim();
  if (!cleanId) throw new Error('Identifier (phone number or JID) is required');

  const jid = cleanId.includes('@') ? normalizeJid(cleanId) : `${cleanId.replace(/\D/g, '')}@s.whatsapp.net`;
  const hmacId = getHashedChatId(jid);
  const phone = extractPhoneNumberFromJid(jid);
  const now = new Date().toISOString();

  const metadataEnvelope = encryptDatabasePayload('contact-metadata', {
    primaryJid: jid,
    alternateJid: null,
    phoneNumber: phone,
    pushName: pushName || null
  });

  transaction((db) => {
    db.prepare(`
      INSERT INTO contacts (contact_id, status, encrypted_metadata, first_detected_at, last_seen_at, approved_at, source)
      VALUES (?, 'APPROVED', ?, ?, ?, ?, 'manual')
      ON CONFLICT(contact_id) DO UPDATE SET status = 'APPROVED', approved_at = excluded.approved_at
    `).run(hmacId, JSON.stringify(metadataEnvelope), now, now, now);

    db.prepare(`
      INSERT OR IGNORE INTO contact_aliases (contact_id, alias_chat_id)
      VALUES (?, ?)
    `).run(hmacId, hmacId);
  });

  recordAuditLog({
    action: 'contact.manual_add',
    actor,
    details: { contactId: hmacId },
    ipAddress
  });

  emitSocketEvent('contact.approved', { contactId: hmacId, status: 'APPROVED', approvedAt: now });
  return getContactById(hmacId);
}

export function deleteContact(contactId, { actor = 'admin', ipAddress = null } = {}) {
  const contact = queryOne('SELECT * FROM contacts WHERE contact_id = ?', [contactId]);
  if (!contact) throw new Error('Contact not found');

  // Deleting a contact removes the contact and aliases, but conversation memory is preserved!
  transaction((db) => {
    db.prepare('DELETE FROM contact_aliases WHERE contact_id = ?').run(contactId);
    db.prepare('DELETE FROM contacts WHERE contact_id = ?').run(contactId);
  });

  recordAuditLog({
    action: 'contact.delete',
    actor,
    details: { contactId },
    ipAddress
  });

  return { success: true, contactId, message: 'Contact deleted successfully' };
}

export function getContactStatistics() {
  const rows = queryAll('SELECT status, COUNT(*) as count FROM contacts GROUP BY status');
  const stats = {
    total: 0,
    approved: 0,
    pending: 0,
    rejected: 0,
    revoked: 0
  };

  for (const r of rows) {
    const s = r.status.toLowerCase();
    if (s in stats) {
      stats[s] = r.count;
    }
    stats.total += r.count;
  }

  return stats;
}
