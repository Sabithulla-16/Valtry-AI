import assert from 'node:assert/strict';
import { initializeDatabase, closeDatabase } from '../src/database/database.js';
import {
  isSetupComplete,
  getOrCreateSetupSecret,
  setupAdmin,
  login,
  refreshSession,
  logout,
  validateAccessToken,
  changePassword,
  getCurrentUser
} from '../src/services/auth-service.js';

console.log('Testing Authentication Service...');

// Use an in-memory database for isolation
closeDatabase();
await initializeDatabase(':memory:');

// 1. Initial setup status
assert.equal(isSetupComplete(), false, 'Setup should not be complete initially');

const secret = await getOrCreateSetupSecret();
assert.ok(secret && secret.length >= 24, 'Setup secret should be generated');

// 2. Reject setup with wrong secret
await assert.rejects(
  async () => {
    await setupAdmin({
      username: 'admin',
      password: 'SecurePassword123!',
      setupSecret: 'wrong-secret'
    });
  },
  /Invalid setup secret/,
  'Setup with wrong secret must fail'
);

// 3. Reject setup with weak password
await assert.rejects(
  async () => {
    await setupAdmin({
      username: 'admin',
      password: '123',
      setupSecret: secret
    });
  },
  /Password must be at least 8 characters long/,
  'Weak password must be rejected'
);

// 4. Successful setup
const setupResult = await setupAdmin({
  username: 'admin',
  password: 'SecurePassword123!',
  setupSecret: secret
});
assert.equal(setupResult.success, true);
assert.equal(isSetupComplete(), true, 'Setup should now be complete');

// 5. Subsequent setup must fail
await assert.rejects(
  async () => {
    await setupAdmin({
      username: 'admin2',
      password: 'SecurePassword123!',
      setupSecret: secret
    });
  },
  /already been completed/,
  'Subsequent setup must be rejected'
);

// 6. Login with incorrect password
assert.throws(
  () => {
    login({ username: 'admin', password: 'WrongPassword!' });
  },
  /Invalid username or password/,
  'Incorrect password must be rejected'
);

// 7. Successful login
const loginRes = login({ username: 'admin', password: 'SecurePassword123!' });
assert.ok(loginRes.accessToken, 'Access token must be returned');
assert.ok(loginRes.refreshToken, 'Refresh token must be returned');
assert.equal(loginRes.user.username, 'admin');

// 8. Validate access token
const validated = validateAccessToken(loginRes.accessToken);
assert.ok(validated, 'Valid access token should be accepted');
assert.equal(validated.user.username, 'admin');

// 9. Invalid access token
assert.equal(validateAccessToken('fake-token-12345'), null);

// 10. Refresh token rotation
const refreshed = refreshSession({ refreshToken: loginRes.refreshToken });
assert.ok(refreshed.accessToken, 'New access token should be generated');
assert.ok(refreshed.refreshToken, 'New refresh token should be generated');
assert.notEqual(refreshed.refreshToken, loginRes.refreshToken, 'Refresh token must be rotated');

// 11. Old refresh token should be revoked
assert.throws(
  () => {
    refreshSession({ refreshToken: loginRes.refreshToken });
  },
  /Invalid or revoked refresh token/,
  'Re-using previous refresh token must fail'
);

// 12. Logout
logout({ accessToken: refreshed.accessToken });
assert.equal(validateAccessToken(refreshed.accessToken), null, 'Logged out access token must be rejected');

// 13. Login again and test change password
const freshLogin = login({ username: 'admin', password: 'SecurePassword123!' });
const userProfile = getCurrentUser(freshLogin.user.id);
assert.equal(userProfile.username, 'admin');

const changeRes = changePassword({
  userId: freshLogin.user.id,
  currentPassword: 'SecurePassword123!',
  newPassword: 'NewSecurePassword456!'
});
assert.equal(changeRes.success, true);

// Old password should fail now
assert.throws(
  () => {
    login({ username: 'admin', password: 'SecurePassword123!' });
  },
  /Invalid username or password/
);

// New password succeeds
const afterPassLogin = login({ username: 'admin', password: 'NewSecurePassword456!' });
assert.ok(afterPassLogin.accessToken);

closeDatabase();
console.log('PASS: Authentication test completed successfully.');
