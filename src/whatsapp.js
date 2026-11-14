import {
  connectWhatsAppClient,
  disconnectWhatsAppClient,
  getWhatsAppStatus,
  getWhatsAppQrStatus,
  getWhatsAppAccount,
  logoutWhatsAppClient
} from './services/whatsapp-service.js';

export async function startWhatsAppClient() {
  return connectWhatsAppClient();
}

export async function stopWhatsAppClient() {
  return disconnectWhatsAppClient();
}

export {
  connectWhatsAppClient,
  disconnectWhatsAppClient,
  logoutWhatsAppClient,
  getWhatsAppStatus,
  getWhatsAppQrStatus,
  getWhatsAppAccount
};
