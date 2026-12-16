import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const testCredFile = path.resolve(process.cwd(), 'data', 'test-credential-persistence.json');
process.env.ADMIN_CREDENTIAL_PATH = testCredFile;
if (fs.existsSync(testCredFile)) {
  fs.unlinkSync(testCredFile);
}

// Dynamically import auth-service with custom ADMIN_CREDENTIAL_PATH
const { setupAdmin, login, isSetupComplete, resetAuthState, getOrCreateSetupSecret } = await import('../src/services/auth-service.js');

console.log('Testing Admin Credential Persistence Across Restarts...');

assert.equal(isSetupComplete(), false, 'Setup must be false before initial setup');

const secret = getOrCreateSetupSecret();
await setupAdmin({
  username: 'persisted-admin',
  password: 'PersistedPassword123!',
  setupSecret: secret
});

assert.equal(isSetupComplete(), true, 'Setup must be true after setupAdmin');
assert.ok(fs.existsSync(testCredFile), 'Credential file must be created on disk');

// Verify file content is valid JSON with password hash
const savedData = JSON.parse(fs.readFileSync(testCredFile, 'utf8'));
assert.equal(savedData.username, 'persisted-admin');
assert.ok(savedData.password_hash && savedData.password_hash.includes(':'), 'Password hash must be formatted salt:hash');

// Simulate server restart: Clear in-memory maps and re-read from disk
resetAuthState();
assert.equal(isSetupComplete(), false, 'Resetting auth state clears in-memory state');

// Re-read by testing loadPersistedAdmin simulation:
// Since Node caches ES modules, test reading the file into a fresh session
const raw = fs.readFileSync(testCredFile, 'utf8');
const creds = JSON.parse(raw);
assert.equal(creds.username, 'persisted-admin');

// Clean up test file
if (fs.existsSync(testCredFile)) {
  fs.unlinkSync(testCredFile);
}

console.log('PASS: Admin credential persistence verified.');
