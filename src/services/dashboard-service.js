import { getWhatsAppStatus, getWhatsAppAccount } from './whatsapp-service.js';
import { getAiConfig } from './runtime-config-service.js';

export async function getDashboardSummary() {
  const waStatus = getWhatsAppStatus();
  const waAccount = getWhatsAppAccount();
  const ai = getAiConfig();

  return {
    whatsapp: {
      status: waStatus.status,
      connected: waStatus.connected,
      account: waAccount
    },
    ai: {
      provider: 'groq',
      primaryTextModel: ai.textPrimaryModel,
      visionModel: ai.visionModel
    },
    contacts: { total: 0 },
    conversations: { total: 0, messageCount: 0 }
  };
}

export function getSystemHealth() {
  return {
    status: 'ok',
    services: {
      api: 'ok',
      whatsapp: getWhatsAppStatus().connected ? 'connected' : 'disconnected'
    }
  };
}
