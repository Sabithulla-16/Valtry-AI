import assert from 'node:assert/strict';
import { initializeRuntimeConfig } from '../src/services/runtime-config-service.js';
import {
  getWhatsAppStatus,
  getWhatsAppQrStatus,
  getWhatsAppAccount,
  disconnectWhatsAppClient
} from '../src/services/whatsapp-service.js';

console.log('Testing WhatsApp Lifecycle Service...');

initializeRuntimeConfig();

// 1. Initial status
const status = getWhatsAppStatus();
assert.equal(status.status, 'DISCONNECTED');
assert.equal(status.connected, false);

// 2. Initial QR and Account
assert.equal(getWhatsAppQrStatus(), null);
assert.equal(getWhatsAppAccount(), null);

// 3. Disconnect while already disconnected
const discRes = await disconnectWhatsAppClient();
assert.equal(discRes.status, 'DISCONNECTED');
assert.equal(discRes.connected, false);

console.log('PASS: WhatsApp lifecycle test completed successfully.');
