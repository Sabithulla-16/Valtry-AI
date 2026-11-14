import assert from 'node:assert/strict';
import { initializeDatabase, closeDatabase, queryOne } from '../src/database/database.js';
import {
  checkContactAuthorization,
  approveContact,
  rejectContact,
  revokeContact,
  manualAddContact,
  getContacts,
  getContactById,
  deleteContact,
  getContactStatistics,
  migrateEnvAllowlist
} from '../src/services/contact-service.js';

console.log('Testing Contact Management Service...');

closeDatabase();
await initializeDatabase(':memory:');

// 1. One-time allowlist migration
const migRes = migrateEnvAllowlist();
assert.ok(migRes.migrated !== undefined, 'Migration should run');

// Second run should report already migrated
const migRes2 = migrateEnvAllowlist();
assert.equal(migRes2.migrated, false);

// 2. Unknown incoming contact detection
const testJid = '919876543210@s.whatsapp.net';
const auth1 = checkContactAuthorization({
  primaryJid: testJid,
  pushName: 'Test Contact'
});
assert.equal(auth1.authorized, false, 'Unknown contact must not be authorized');
assert.equal(auth1.status, 'PENDING');
assert.ok(auth1.contactId.startsWith('chat_'), 'Contact ID must be HMAC format');

// Verify database record has encrypted metadata, not plaintext
const dbRow = queryOne('SELECT * FROM contacts WHERE contact_id = ?', [auth1.contactId]);
assert.ok(dbRow, 'Contact must exist in database');
assert.equal(dbRow.status, 'PENDING');
assert.ok(dbRow.encrypted_metadata.includes('valtry-db-encrypted'), 'Metadata must be stored encrypted');
assert.ok(!dbRow.encrypted_metadata.includes(testJid), 'Plaintext JID must not appear in encrypted payload wrapper');

// 3. Repeat incoming check from same contact
const auth2 = checkContactAuthorization({
  primaryJid: testJid,
  pushName: 'Test Contact Updated'
});
assert.equal(auth2.authorized, false, 'Pending contact must remain unauthorized');
assert.equal(auth2.contactId, auth1.contactId);

// 4. Alternate JID matching (e.g. LID vs phone number JID)
const altJid = '123456789@lid';
const authAlt = checkContactAuthorization({
  primaryJid: testJid,
  alternateJid: altJid
});
assert.equal(authAlt.contactId, auth1.contactId, 'Alternate JID should resolve to same contact');

// 5. Approve contact
const approved = approveContact(auth1.contactId);
assert.equal(approved.status, 'APPROVED');

// Immediate authorization effect
const authAfterApprove = checkContactAuthorization({ primaryJid: testJid });
assert.equal(authAfterApprove.authorized, true, 'Approved contact must be authorized immediately');

// 6. Revoke contact
const revoked = revokeContact(auth1.contactId);
assert.equal(revoked.status, 'REVOKED');

const authAfterRevoke = checkContactAuthorization({ primaryJid: testJid });
assert.equal(authAfterRevoke.authorized, false, 'Revoked contact must lose access immediately');

// 7. Reject contact
const rejected = rejectContact(auth1.contactId);
assert.equal(rejected.status, 'REJECTED');

const authAfterReject = checkContactAuthorization({ primaryJid: testJid });
assert.equal(authAfterReject.authorized, false, 'Rejected contact must lose access immediately');

// 8. Manual add contact
const manual = manualAddContact({
  identifier: '+15551234567',
  pushName: 'Manual VIP'
});
assert.equal(manual.status, 'APPROVED');
assert.equal(manual.pushName, 'Manual VIP');
assert.equal(manual.phoneNumber, '15551234567');

const manualCheck = checkContactAuthorization({ primaryJid: '15551234567@s.whatsapp.net' });
assert.equal(manualCheck.authorized, true, 'Manually added contact should be authorized');

// 9. Statistics and listing
const stats = getContactStatistics();
assert.ok(stats.total >= 2);
assert.ok(stats.approved >= 1);
assert.ok(stats.rejected >= 1);

const list = getContacts({ limit: 10 });
assert.ok(list.items.length >= 2);

// Search by name
const searchRes = getContacts({ search: 'Manual VIP' });
assert.equal(searchRes.items.length, 1);
assert.equal(searchRes.items[0].pushName, 'Manual VIP');

// 10. Delete contact
const delRes = deleteContact(manual.contactId);
assert.equal(delRes.success, true);
assert.equal(getContactById(manual.contactId), null);

closeDatabase();
console.log('PASS: Contact Management test completed successfully.');
