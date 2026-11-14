process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initializeDatabase, closeDatabase } from '../src/database/database.js';
import { initializeMemoryStore } from '../src/memory-store.js';
import { initializeRuntimeConfig } from '../src/services/runtime-config-service.js';
import { getOrCreateSetupSecret } from '../src/services/auth-service.js';
import { app } from '../src/index.js';

console.log('Testing End-to-End REST APIs...');

closeDatabase();
await initializeDatabase(':memory:');
await initializeMemoryStore();
initializeRuntimeConfig();

const secret = await getOrCreateSetupSecret();

const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/api/v1`;

// 1. Unauthenticated requests to protected endpoints must fail with 401
const unauthRes = await fetch(`${baseUrl}/whatsapp/status`);
assert.equal(unauthRes.status, 401, 'Unauthenticated access must be rejected with 401');
const unauthData = await unauthRes.json();
assert.equal(unauthData.success, false);
assert.equal(unauthData.error.code, 'UNAUTHORIZED');

// 2. Setup administrator
const setupRes = await fetch(`${baseUrl}/auth/setup`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'e2e-admin',
    password: 'E2ESecurePassword123!',
    setupSecret: secret
  })
});
assert.equal(setupRes.status, 201, 'Setup should return 201');
const setupData = await setupRes.json();
assert.equal(setupData.success, true);

// 3. Login
const loginRes = await fetch(`${baseUrl}/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'e2e-admin',
    password: 'E2ESecurePassword123!'
  })
});
assert.equal(loginRes.status, 200);
const loginData = await loginRes.json();
assert.ok(loginData.data.accessToken);
const token = loginData.data.accessToken;
const authHeaders = {
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json'
};

// 4. GET /auth/me
const meRes = await fetch(`${baseUrl}/auth/me`, { headers: authHeaders });
assert.equal(meRes.status, 200);
const meData = await meRes.json();
assert.equal(meData.data.username, 'e2e-admin');

// 5. GET /whatsapp/status
const waRes = await fetch(`${baseUrl}/whatsapp/status`, { headers: authHeaders });
assert.equal(waRes.status, 200);
const waData = await waRes.json();
assert.equal(waData.success, true);

// 6. Manual add contact
const addContactRes = await fetch(`${baseUrl}/contacts/manual-add`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    identifier: '+19998887777',
    pushName: 'E2E VIP'
  })
});
assert.equal(addContactRes.status, 201);
const addedContact = await addContactRes.json();
assert.equal(addedContact.data.pushName, 'E2E VIP');

// 7. GET /contacts
const contactsRes = await fetch(`${baseUrl}/contacts`, { headers: authHeaders });
assert.equal(contactsRes.status, 200);
const contactsData = await contactsRes.json();
assert.ok(contactsData.data.items.length >= 1);

// 8. GET /contacts/statistics
const contactStatsRes = await fetch(`${baseUrl}/contacts/statistics`, { headers: authHeaders });
assert.equal(contactStatsRes.status, 200);

// 9. GET & PUT /config/ai
const configAiRes = await fetch(`${baseUrl}/config/ai`, { headers: authHeaders });
assert.equal(configAiRes.status, 200);

const putAiRes = await fetch(`${baseUrl}/config/ai`, {
  method: 'PUT',
  headers: authHeaders,
  body: JSON.stringify({
    systemPrompt: 'Updated E2E prompt'
  })
});
assert.equal(putAiRes.status, 200);
const putAiData = await putAiRes.json();
assert.equal(putAiData.data.systemPrompt, 'Updated E2E prompt');

// 10. GET /ai/provider
const provRes = await fetch(`${baseUrl}/ai/provider`, { headers: authHeaders });
assert.equal(provRes.status, 200);
const provData = await provRes.json();
assert.equal(provData.data.masked, true);

// 11. GET /ai/models and /ai/models/status
const modelsRes = await fetch(`${baseUrl}/ai/models`, { headers: authHeaders });
assert.equal(modelsRes.status, 200);

const modelStatusRes = await fetch(`${baseUrl}/ai/models/status`, { headers: authHeaders });
assert.equal(modelStatusRes.status, 200);

// 12. GET /conversations and /memory/statistics
const convRes = await fetch(`${baseUrl}/conversations`, { headers: authHeaders });
assert.equal(convRes.status, 200);

const memRes = await fetch(`${baseUrl}/memory/statistics`, { headers: authHeaders });
assert.equal(memRes.status, 200);

// 13. GET /dashboard/summary, /activity, /usage
const dashRes = await fetch(`${baseUrl}/dashboard/summary`, { headers: authHeaders });
assert.equal(dashRes.status, 200);
const dashData = await dashRes.json();
assert.equal(dashData.data.ai.provider, 'groq');

const actRes = await fetch(`${baseUrl}/dashboard/activity`, { headers: authHeaders });
assert.equal(actRes.status, 200);

const usageRes = await fetch(`${baseUrl}/dashboard/usage`, { headers: authHeaders });
assert.equal(usageRes.status, 200);

// 14. GET /system/status, /system/health, /system/info
const sysStatRes = await fetch(`${baseUrl}/system/status`);
assert.equal(sysStatRes.status, 200);

const sysHealthRes = await fetch(`${baseUrl}/system/health`, { headers: authHeaders });
assert.equal(sysHealthRes.status, 200);

const sysInfoRes = await fetch(`${baseUrl}/system/info`, { headers: authHeaders });
assert.equal(sysInfoRes.status, 200);

// Clean up
await new Promise((resolve) => server.close(resolve));
closeDatabase();

console.log('PASS: All End-to-End REST APIs verified successfully.');
process.exit(0);
