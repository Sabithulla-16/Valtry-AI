import { getFirewallSettings, updateFirewallSettings } from './firewall-service.js';
import { getAiConfig, getWhatsAppConfig, updateCategoryConfig } from './runtime-config-service.js';
import { config } from '../config.js';
import { getWhatsAppStatus, getWhatsAppAccount, sendOutgoingMessage } from './whatsapp-service.js';
import { createLogger } from '../logger.js';

const log = createLogger('commands');

function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

export function isCommand(text) {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (trimmed.startsWith('!') || trimmed.startsWith('/')) return true;
  const lower = trimmed.toLowerCase();
  return ['settings', 'status', 'help', 'model', 'dryrun', 'ping', 'prompt'].includes(lower);
}

export async function handleSelfChatCommand(chatId, text) {
  const trimmed = String(text || '').trim();
  const cleanCmd = trimmed.startsWith('!') || trimmed.startsWith('/') ? trimmed.slice(1).trim() : trimmed;
  const [cmdRaw, ...argParts] = cleanCmd.split(/\s+/);
  const command = (cmdRaw || '').toLowerCase();
  const args = argParts.join(' ').trim();

  const fw = getFirewallSettings();
  const ai = getAiConfig();
  const waConfig = getWhatsAppConfig();
  const waStatus = getWhatsAppStatus();
  const account = getWhatsAppAccount();
  const activePrompt = (ai?.systemPrompt || config.systemPrompt || '').trim();

  let replyText = '';

  switch (command) {
    case 'settings': {
      const promptSnippet = activePrompt.length > 200
        ? `${activePrompt.slice(0, 200)}...`
        : activePrompt || '(default system prompt)';

      const primaryModel = fw.model || ai?.primaryModel || config.textPrimaryModel || 'openai/gpt-oss-120b';
      const fallbackList = Array.isArray(ai?.fallbackModels) ? ai.fallbackModels : (config.textFallbackModels || []);
      const visionModel = ai?.visionModel || config.visionModel || 'qwen/qwen3.8-27b';

      replyText = [
        '⚙️ *Valtry Assistant Settings*',
        '',
        `• *Primary Text Model:* ${primaryModel}`,
        `• *Fallback Models:* ${fallbackList.join(', ')}`,
        `• *Vision Model:* ${visionModel}`,
        `• *Dry Run Mode:* ${fw.dryRun ? '⚠️ Enabled (Replies are logged, not sent)' : '✅ Disabled (Live replies active)'}`,
        `• *Groups Allowed:* ${waConfig.allowGroups ? 'Yes' : 'No'}`,
        `• *Rate Limit:* Adaptive (max 8 msgs/min)`,
        `• *Anti-Ban Protection:* Active (Device Fingerprint, Reply-Only Guard)`,
        '',
        '📝 *Active System Prompt:*',
        `"${promptSnippet}"`,
        '',
        '💡 _Tip: Type *!prompt* to view the entire system prompt, or *!help* for commands._'
      ].join('\n');
      break;
    }

    case 'status': {
      const uptimeStr = formatUptime(process.uptime());
      const phone = account?.phone ? `+${account.phone}` : (account?.jid || 'Unknown');
      const name = account?.name || 'Valtry Assistant';

      replyText = [
        '📊 *Valtry Assistant Status*',
        '',
        `• *Connection:* ${waStatus.connected ? '🟢 Connected (WhatsApp Web)' : '🔴 ' + waStatus.status}`,
        `• *Account:* ${phone} (${name})`,
        `• *Uptime:* ${uptimeStr}`,
        `• *Active Model:* ${fw.model || ai?.primaryModel || config.textPrimaryModel || 'openai/gpt-oss-120b'}`,
        `• *Dry Run:* ${fw.dryRun ? 'Enabled' : 'Disabled'}`,
        `• *System Health:* Normal`
      ].join('\n');
      break;
    }

    case 'prompt': {
      replyText = [
        '📝 *Active System Prompt for Valtry AI:*',
        '',
        activePrompt || '(No custom system prompt configured; using default)'
      ].join('\n');
      break;
    }

    case 'help': {
      replyText = [
        '🤖 *Valtry Assistant Management Commands*',
        '',
        '• *!settings* - View runtime settings, models & prompt preview',
        '• *!status* - Check assistant connection status, uptime & health',
        '• *!prompt* - Display the full active system prompt',
        '• *!model* - View current active AI model',
        '• *!model <model_id>* - Switch primary AI text model at runtime',
        '• *!dryrun [on|off]* - Enable or disable dry run mode',
        '• *!ping* - Test assistant responsiveness'
      ].join('\n');
      break;
    }

    case 'model': {
      if (args) {
        updateFirewallSettings({ model: args });
        updateCategoryConfig('ai', { primaryModel: args });
        replyText = `✅ Primary text model switched to: *${args}*`;
      } else {
        replyText = [
          '🧠 *AI Model Configuration*',
          '',
          `• *Primary Text Model:* ${fw.model || ai?.primaryModel || config.textPrimaryModel || 'openai/gpt-oss-120b'}`,
          `• *Fallback Text Models:* ${(Array.isArray(ai?.fallbackModels) ? ai.fallbackModels : (config.textFallbackModels || [])).join(', ')}`,
          `• *Vision Model:* ${ai?.visionModel || config.visionModel || 'qwen/qwen3.8-27b'}`,
          '',
          'To switch models, type: *!model <model_id>* (e.g. `!model openai/gpt-oss-20b`)'
        ].join('\n');
      }
      break;
    }

    case 'dryrun': {
      const lowerArg = args.toLowerCase();
      if (lowerArg === 'on' || lowerArg === 'enable' || lowerArg === 'true' || lowerArg === '1') {
        updateFirewallSettings({ dryRun: true });
        replyText = '⚠️ Dry run mode is now *ENABLED*. AI replies will be evaluated and logged, but will not be sent to WhatsApp contacts.';
      } else if (lowerArg === 'off' || lowerArg === 'disable' || lowerArg === 'false' || lowerArg === '0') {
        updateFirewallSettings({ dryRun: false });
        replyText = '✅ Dry run mode is now *DISABLED*. Live replies will be sent to approved WhatsApp contacts.';
      } else {
        replyText = [
          `ℹ️ *Dry Run Mode:* ${fw.dryRun ? 'ENABLED' : 'DISABLED'}`,
          '',
          'Usage:',
          '• *!dryrun on* - Enable dry run mode',
          '• *!dryrun off* - Disable dry run mode'
        ].join('\n');
      }
      break;
    }

    case 'ping': {
      const uptimeStr = formatUptime(process.uptime());
      replyText = `🏓 Pong! Valtry AI assistant is online and operational. Uptime: ${uptimeStr}`;
      break;
    }

    default: {
      replyText = `❓ Unknown command: *!${command}*\nType *!help* to see available commands.`;
      break;
    }
  }

  log.debug('Executed self-chat command', { command });
  return await sendOutgoingMessage(chatId, replyText);
}
