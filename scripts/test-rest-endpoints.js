process.env.NODE_ENV = 'test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { initializeRuntimeConfig } from '../src/services/runtime-config-service.js';
import { getOrCreateSetupSecret, resetAuthState } from '../src/services/auth-service.js';
import { app } from '../src/index.js';

console.log('Testing End-to-End REST APIs on reduced surface...');

resetAuthState();
initializeRuntimeConfig();
const secret = getOrCreateSetupSecret();

const server = http.createServer(app);
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/api/v1`;
const rootUrl = `http://127.0.0.1:${port}`;

try {
  // 1. Health check endpoints: GET /api/health and GET /health
  const healthRes1 = await fetch(`${rootUrl}/api/health`);
  assert.equal(healthRes1.status, 200, 'GET /api/health must return 200');
  const healthData1 = await healthRes1.json();
  assert.equal(healthData1.status, 'ok');

  const healthRes2 = await fetch(`${rootUrl}/health`);
  assert.equal(healthRes2.status, 200, 'GET /health must return 200');

  // 2. Unauthenticated request to protected WhatsApp pairing endpoint must fail with 401
  const unauthRes = await fetch(`${baseUrl}/whatsapp/status`);
  assert.equal(unauthRes.status, 401, 'Unauthenticated access must be rejected with 401');
  const unauthData = await unauthRes.json();
  assert.equal(unauthData.success, false);

  // 3. Setup administrator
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

  // 4. Login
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

  // 5. GET /auth/me
  const meRes = await fetch(`${baseUrl}/auth/me`, { headers: authHeaders });
  assert.equal(meRes.status, 200);
  const meData = await meRes.json();
  assert.equal(meData.data.username, 'e2e-admin');

  // 6. QR pairing endpoints under /whatsapp
  const waRes = await fetch(`${baseUrl}/whatsapp/status`, { headers: authHeaders });
  assert.equal(waRes.status, 200);
  const waData = await waRes.json();
  assert.equal(waData.success, true);

  const qrStatusRes = await fetch(`${baseUrl}/whatsapp/qr-status`, { headers: authHeaders });
  assert.equal(qrStatusRes.status, 200);

  // 7. Verify removed/disabled conversation & storage endpoints return 404
  const deletedConversationEndpoints = [
    `${baseUrl}/conversations`,
    `${baseUrl}/contacts`,
    `${baseUrl}/dashboard/summary`,
    `${baseUrl}/memory/statistics`,
    `${rootUrl}/api/chat`
  ];

  for (const url of deletedConversationEndpoints) {
    const res = await fetch(url, { headers: authHeaders });
    assert.equal(res.status, 404, `Conversation storage endpoint ${url} must return 404 (disabled/removed)`);
  }

  // Verify non-conversation config and AI catalog routes return 200
  const configRes = await fetch(`${baseUrl}/config`, { headers: authHeaders });
  assert.equal(configRes.status, 200, 'Config endpoint must return 200');

  const aiModelsRes = await fetch(`${baseUrl}/ai/models`, { headers: authHeaders });
  assert.equal(aiModelsRes.status, 200, 'AI models endpoint must return 200');

  console.log('PASS: All End-to-End REST APIs on reduced surface verified successfully.');
} finally {
  await new Promise((resolve) => server.close(resolve));
}
