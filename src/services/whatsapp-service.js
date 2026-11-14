import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import { mkdir, rm, unlink } from 'node:fs/promises';
import path from 'node:path';
import { config as envConfig } from '../config.js';
import { encodeImageAsDataUrl } from '../image-utils.js';
import { getHashedChatId, normalizeJid, shouldProcessWhatsAppUpsert } from '../message-filter.js';
import { replyInConversation, resetConversation } from '../conversation-service.js';
import {
  checkContactAuthorization,
  extractPhoneNumberFromJid
} from './contact-service.js';
import { getWhatsAppConfig, getAiConfig } from './runtime-config-service.js';
import { emitSocketEvent } from '../realtime/socket-events.js';
import { recordAuditLog, recordMetric } from './audit-service.js';

let activeSocket = null;
let reconnectTimer = null;
let stopping = false;
let sessionConnectedAtMs = 0;
let connectionGeneration = 0;
let qrGeneration = 0;
let logoutPromise = null;
let connectionState = 'DISCONNECTED'; // DISCONNECTED | CONNECTING | CONNECTED | DISCONNECTING | LOGGING_OUT
let currentQr = null; // { qr, expiresAt }
let linkedAccount = null; // { jid, name, phone }
const processedMessageIds = new Set();
const botSentMessageIds = new Set();
const mediaLogger = pino({ level: 'silent' });

function rememberMessageId(id) {
  if (!id) return false;
  if (processedMessageIds.has(id)) return true;
  processedMessageIds.add(id);
  if (processedMessageIds.size > 2000) {
    processedMessageIds.delete(processedMessageIds.values().next().value);
  }
  return false;
}

function rememberBotSentId(id) {
  if (!id) return;
  botSentMessageIds.add(id);
  rememberMessageId(id);
  if (botSentMessageIds.size > 2000) {
    botSentMessageIds.delete(botSentMessageIds.values().next().value);
  }
}

function unwrapMessageContent(message) {
  let current = message;
  const wrappers = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage'
  ];
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const wrapper = wrappers.find((key) => current?.[key]?.message);
    if (!wrapper) break;
    current = current[wrapper].message;
  }
  return current || {};
}

function extractText(message) {
  const content = unwrapMessageContent(message.message);
  return (
    content.conversation ||
    content.extendedTextMessage?.text ||
    content.imageMessage?.caption ||
    content.videoMessage?.caption ||
    content.documentMessage?.caption ||
    ''
  ).trim();
}

async function downloadWhatsAppImage(sock, message, imageMessage, maxBytes) {
  const declaredBytes = Number(imageMessage.fileLength?.toString?.() ?? imageMessage.fileLength ?? 0);
  if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
    throw new Error('Image exceeds the configured size limit.');
  }

  const buffer = await downloadMediaMessage(message, 'buffer', {}, {
    logger: mediaLogger,
    reuploadRequest: sock.updateMediaMessage
  });

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('WhatsApp did not return image data.');
  }
  if (buffer.length > maxBytes) {
    throw new Error('Image exceeds the configured size limit.');
  }

  return { ...encodeImageAsDataUrl(buffer), sizeBytes: buffer.length };
}

async function sendWhatsAppMessage(sock, chatId, content) {
  if (!sock) {
    console.warn('[WhatsApp] Cannot send message; active socket not present.');
    return;
  }
  try {
    const sent = await sock.sendMessage(chatId, content);
    if (sent?.key?.id) {
      rememberBotSentId(sent.key.id);
    }
    return sent;
  } catch (err) {
    console.warn(`[WhatsApp] Delivery to ${chatId} failed: ${err.message}`);
    throw err;
  }
}

async function sendNotice(sock, chatId, text, dryRun = false) {
  if (dryRun) {
    console.log('[DRY RUN] Would send notice:', text);
    return;
  }
  try {
    return await sendWhatsAppMessage(sock, chatId, { text });
  } catch (err) {
    console.error('[WhatsApp] sendNotice failed:', err.message);
  }
}

function isUserSelfChat(sock, chatId, message) {
  if (!chatId) return false;

  // Groups can NEVER be a 1-on-1 private self-chat
  if (chatId.endsWith('@g.us')) return false;

  const currentMe = sock?.user || linkedAccount || {};
  const myId = currentMe.id || currentMe.jid;
  const myLid = currentMe.lid;
  const myPhone = extractPhoneNumberFromJid(myId) || currentMe.phone;

  const myJidNormalized = myId ? normalizeJid(myId) : '';
  const myLidNormalized = myLid ? normalizeJid(myLid) : '';
  const myLidUser = myLidNormalized ? myLidNormalized.split('@')[0] : '';

  const normalizedChatId = normalizeJid(chatId);
  const chatPhone = extractPhoneNumberFromJid(chatId);
  const chatUser = normalizedChatId ? normalizedChatId.split('@')[0] : '';

  // 1. Matched by phone number
  if (myPhone && chatPhone && myPhone === chatPhone) return true;

  // 2. Matched by direct normalized JID
  if (myJidNormalized && normalizedChatId === myJidNormalized) return true;

  // 3. Matched by LID (WhatsApp multi-device self-chat identifier)
  if (myLidNormalized && normalizedChatId === myLidNormalized) return true;
  if (myLidUser && chatUser && myLidUser === chatUser) return true;

  // 4. Inspect remoteJidAlt if provided by Baileys
  const alt = message?.key?.remoteJidAlt;
  if (alt && !alt.endsWith('@g.us')) {
    const altNormalized = normalizeJid(alt);
    const altPhone = extractPhoneNumberFromJid(alt);
    const altUser = altNormalized ? altNormalized.split('@')[0] : '';
    if (myPhone && altPhone && myPhone === altPhone) return true;
    if (myJidNormalized && altNormalized === myJidNormalized) return true;
    if (myLidNormalized && altNormalized === myLidNormalized) return true;
    if (myLidUser && altUser && myLidUser === altUser) return true;
  }

  return false;
}

async function writeQrImage(qr) {
  try {
    const filePath = path.resolve(envConfig.waQrImagePath);
    await mkdir(path.dirname(filePath), { recursive: true });
    await QRCode.toFile(filePath, qr, {
      type: 'png',
      width: 560,
      margin: 3,
      errorCorrectionLevel: 'H'
    });
  } catch (err) {
    console.warn('[WhatsApp] Could not write optional local QR PNG:', err.message);
  }
}

async function removeQrImage() {
  try {
    await unlink(path.resolve(envConfig.waQrImagePath));
  } catch {
    // ignore
  }
}

async function handleIncomingMessage(sock, message, upsertType) {
  if (!message?.key) return;

  // Ignore messages sent by our bot itself to prevent any loop
  if (botSentMessageIds.has(message.key.id)) return;
  if (rememberMessageId(message.key.id)) return;

  const chatId = message.key.remoteJid;
  if (!chatId || chatId === 'status@broadcast') return;
  if (chatId.endsWith('@broadcast') || chatId.endsWith('@newsletter')) return;

  // Detect self-chat (administrator messaging their own linked number or LID)
  const isSelfChat = isUserSelfChat(sock, chatId, message);

  const waConfig = getWhatsAppConfig();
  const aiConfig = getAiConfig();

  // If fromMe is true:
  // - In self-chat (Message yourself), messages are typed by the user to themselves, so we process them.
  // - If it's NOT self-chat, fromMe means an outgoing chat sent to another contact, so we ignore it.
  if (message.key.fromMe && !isSelfChat) {
    return;
  }

  if (isSelfChat) {
    if (upsertType === 'append') {
      const rawTimestamp = message.messageTimestamp;
      const seconds = typeof rawTimestamp?.toNumber === 'function' ? rawTimestamp.toNumber() : Number(rawTimestamp);
      const messageTime = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
      if (!messageTime || !sessionConnectedAtMs || messageTime < (sessionConnectedAtMs - 2 * 60 * 1000) || messageTime > (Date.now() + 60 * 1000)) {
        return;
      }
    }
  } else {
    const eligibleEvent = shouldProcessWhatsAppUpsert({
      type: upsertType,
      message,
      connectedAtMs: sessionConnectedAtMs,
      allowedChatIds: new Set(),
      allowedChatIdsAreHashed: true,
      discoveryMode: false
    });

    if (!eligibleEvent) return;
  }

  const isGroup = chatId.endsWith('@g.us');
  if (isGroup && !waConfig.allowGroups) {
    console.log('[WhatsApp] Ignored group message; groups are disabled.');
    return;
  }

  // Real-time contact detection and authorization
  // Self-chat with linked administrator is always approved
  let authCheck = { authorized: true, status: 'APPROVED' };
  if (!isSelfChat) {
    authCheck = checkContactAuthorization({
      primaryJid: chatId,
      alternateJid: message.key.remoteJidAlt,
      pushName: message.pushName
    });
  }

  const chatRef = getHashedChatId(chatId);

  if (!authCheck.authorized) {
    console.log(`[WhatsApp] Ignored non-approved incoming chat (${authCheck.status}): ${chatRef}`);
    return;
  }

  console.log(`[WhatsApp] Accepted approved incoming chat: ${chatRef} ${isSelfChat ? '(Self-Chat Admin)' : ''}`);
  recordMetric({ metricType: 'message.incoming', metadata: { chatRef, isGroup, isSelfChat } });

  const text = extractText(message);
  const content = unwrapMessageContent(message.message);
  const imageMessage = content.imageMessage;
  if (!text && !imageMessage) return;

  const conversationId = `whatsapp:${chatId}`;
  const trimmed = text.trim();

  // ==========================================
  // In-Chat Command Routing
  // ==========================================
  // 1. Reset command (!reset or !clear)
  if (!imageMessage && /^!(reset|clear)$/i.test(trimmed)) {
    await resetConversation(conversationId);
    console.log(`[Memory] Cleared memory for chat: ${chatRef}`);
    await sendNotice(sock, chatId, '🔄 Conversation memory has been cleared. We can start fresh!');
    return;
  }

  // 2. Status command (!status or !ai status)
  if (!imageMessage && /^!(status|ai\s+status)$/i.test(trimmed)) {
    const primary = aiConfig.textPrimaryModel || 'openai/gpt-oss-120b';
    const fallbacks = (aiConfig.textFallbackModels || []).join(', ') || 'None';
    const vision = aiConfig.visionModel || 'qwen/qwen3.8-27b';
    const dryRunNotice = waConfig.whatsappDryRun 
      ? '\n\n⚠️ *Note: Dry Run mode is ON in the Valtry Console. Normal message replies are simulated. Toggle Dry Run OFF in the dashboard header to send live replies.*'
      : '';

    const statusMsg = `🤖 *Valtry AI Status*\n• *Connection:* Active & Online\n• *Primary Model:* ${primary}\n• *Fallbacks:* ${fallbacks}\n• *Vision Model:* ${aiConfig.imageProcessingEnabled ? vision : 'Disabled'}\n• *Dry Run:* ${waConfig.whatsappDryRun ? 'ON (Simulated)' : 'OFF (Live)'}\n• *Memory Store:* AES-256-GCM Encrypted${dryRunNotice}`;
    await sendNotice(sock, chatId, statusMsg);
    return;
  }

  // 3. Models command (!models or !ai models)
  if (!imageMessage && /^!(models|ai\s+models)$/i.test(trimmed)) {
    const modelsMsg = `📋 *Valtry Configured AI Models*\n• *Primary Text:* ${aiConfig.textPrimaryModel || 'openai/gpt-oss-120b'}\n• *Fallback Text:* ${(aiConfig.textFallbackModels || []).join(', ') || 'openai/gpt-oss-20b'}\n• *Vision Multimodal:* ${aiConfig.visionModel || 'qwen/qwen3.8-27b'}\n\n_Configure custom models in the Valtry Console AI Models tab._`;
    await sendNotice(sock, chatId, modelsMsg);
    return;
  }

  // 4. Help command (!help or !ai)
  if (!imageMessage && /^!(help|ai)$/i.test(trimmed)) {
    const helpMsg = `💡 *Valtry AI Commands*\n• *!status* or *!ai status* — View AI model & connection status\n• *!models* — View configured text and vision models\n• *!reset* — Clear conversation memory\n• *!help* — Show available commands\n\n💬 Send any text or photo to chat with Valtry AI!`;
    await sendNotice(sock, chatId, helpMsg);
    return;
  }

  if (!waConfig.aiResponseEnabled || !aiConfig.aiResponseEnabled) {
    console.log('[WhatsApp] AI responses are currently disabled in runtime configuration.');
    return;
  }

  let image;
  if (imageMessage) {
    if (!aiConfig.imageProcessingEnabled) {
      await sendNotice(sock, chatId, 'Image processing is currently disabled.', waConfig.whatsappDryRun);
      return;
    }
    try {
      image = await downloadWhatsAppImage(sock, message, imageMessage, aiConfig.maxImageBytes);
    } catch (error) {
      console.warn('[WhatsApp] Image processing error:', error.message);
      await sendNotice(sock, chatId, 'I could not process that image. Please send a supported image under the size limit.', waConfig.whatsappDryRun);
      return;
    }
  }

  const startedAt = Date.now();
  emitSocketEvent('ai.request.started', { chatRef, hasImage: Boolean(image), startedAt });

  let result;
  try {
    result = await replyInConversation({ conversationId, text, image });
    emitSocketEvent('ai.request.completed', {
      chatRef,
      modelUsed: result.modelUsed,
      durationMs: Date.now() - startedAt,
      fallbackUsed: result.fallbackUsed
    });
    recordMetric({ metricType: 'ai.request.success', metadata: { modelUsed: result.modelUsed } });
  } catch (error) {
    console.error('[WhatsApp] AI request failed:', error.message);
    emitSocketEvent('ai.request.failed', { chatRef, error: error.message });
    recordMetric({ metricType: 'ai.request.failed', metadata: { error: error.message } });
    await sendNotice(sock, chatId, 'Valtry AI is temporarily busy right now. Please try again in a moment.', waConfig.whatsappDryRun);
    return;
  }

  if (waConfig.whatsappDryRun) {
    console.log(`[DRY RUN] AI reply prepared for ${chatRef}. Reply omitted from logs.`);
    if (isSelfChat) {
      await sendNotice(sock, chatId, `🤖 *[Dry Run Simulation]*\n${result.reply}\n\n_(Note: Dry Run is ON. Other users do not receive live replies until Dry Run is toggled OFF in the console.)_`);
    }
    return;
  }

  try {
    await sendWhatsAppMessage(sock, chatId, { text: result.reply });
    console.log(`[WhatsApp] Reply sent to ${chatRef}`);
  } catch (err) {
    console.error(`[WhatsApp] Failed to send reply to ${chatRef}:`, err.message);
  }
}

export async function connectWhatsAppClient({ force = false } = {}) {
  // Wait for any in-flight logout to finalize before creating a replacement socket
  if (logoutPromise) {
    try {
      await logoutPromise;
    } catch {
      // ignore
    }
  }

  if (!force && activeSocket && (connectionState === 'CONNECTING' || connectionState === 'CONNECTED')) {
    return getWhatsAppStatus();
  }

  // Monotonically advance connection generation to invalidate any dangling socket listeners
  const currentGen = ++connectionGeneration;

  // Clear pending reconnect timer and ensure previous socket is closed
  clearTimeout(reconnectTimer);
  if (activeSocket) {
    try {
      activeSocket.end(new Error('Resetting socket for fresh connection'));
    } catch {
      // ignore
    }
    activeSocket = null;
  }

  stopping = false;
  connectionState = 'CONNECTING';
  emitSocketEvent('whatsapp.status', { status: connectionState });

  const authDir = path.resolve(envConfig.waAuthDir);
  await mkdir(authDir, { recursive: true });

  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  if (currentGen !== connectionGeneration) {
    return getWhatsAppStatus();
  }

  const sock = makeWASocket({
    auth: state,
    logger: mediaLogger,
    browser: Browsers.ubuntu('Valtry WhatsApp AI'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    emitOwnEvents: false
  });

  activeSocket = sock;
  sock.ev.on('creds.update', (...args) => {
    if (currentGen !== connectionGeneration) return;
    try {
      const res = saveCreds(...args);
      if (res && typeof res.catch === 'function') {
        res.catch((error) => {
          console.error('[WhatsApp] Failed to save credentials:', error?.message || error);
        });
      }
    } catch (error) {
      console.error('[WhatsApp] Failed to save credentials synchronously:', error?.message || error);
    }
  });

  sock.ev.on('connection.update', async (update) => {
    if (currentGen !== connectionGeneration) return;
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      const currentQrGen = ++qrGeneration;
      let dataUrl = null;
      try {
        dataUrl = await QRCode.toDataURL(qr, {
          width: 320,
          margin: 2,
          color: {
            dark: '#0f172a',
            light: '#ffffff'
          }
        });
      } catch (err) {
        console.warn('[WhatsApp] Could not generate QR data URL:', err.message);
      }

      if (currentGen !== connectionGeneration || currentQrGen !== qrGeneration) return;

      currentQr = {
        qr,
        dataUrl,
        expiresAt: new Date(Date.now() + 60000).toISOString()
      };
      await writeQrImage(qr);
      if (currentGen !== connectionGeneration || currentQrGen !== qrGeneration) return;
      emitSocketEvent('whatsapp.qr', currentQr);
    }

    if (connection === 'open') {
      qrGeneration++;
      connectionState = 'CONNECTED';
      sessionConnectedAtMs = Date.now();
      currentQr = null;

      const userJid = sock.user?.id;
      const userLid = sock.user?.lid;
      linkedAccount = {
        jid: userJid || null,
        lid: userLid || null,
        name: sock.user?.name || 'Valtry Assistant',
        phone: extractPhoneNumberFromJid(userJid)
      };

      await removeQrImage();
      if (currentGen !== connectionGeneration) return;
      console.log('[WhatsApp] Connected and authenticated.');
      emitSocketEvent('whatsapp.connected', { account: linkedAccount, connectedAt: new Date(sessionConnectedAtMs).toISOString() });
      emitSocketEvent('whatsapp.status', getWhatsAppStatus());
    }

    if (connection === 'close') {
      qrGeneration++;
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      currentQr = null;
      activeSocket = null;
      await removeQrImage();

      if (currentGen !== connectionGeneration) return;

      if (statusCode === DisconnectReason.loggedOut) {
        connectionState = 'DISCONNECTED';
        linkedAccount = null;
        console.warn('[WhatsApp] Session logged out.');
        emitSocketEvent('whatsapp.logged_out', { reason: 'Device unlinked or session logged out' });
        emitSocketEvent('whatsapp.status', getWhatsAppStatus());
      } else if (!stopping && shouldReconnect) {
        connectionState = 'CONNECTING';
        emitSocketEvent('whatsapp.reconnecting', { attemptInMs: 3000 });
        emitSocketEvent('whatsapp.status', getWhatsAppStatus());

        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          connectWhatsAppClient({ force: true }).catch((err) => {
            console.error('[WhatsApp] Reconnection failed:', err.message);
          });
        }, 3000);
      } else {
        connectionState = 'DISCONNECTED';
        emitSocketEvent('whatsapp.disconnected', { reason: 'Disconnected by administrator or shutdown' });
        emitSocketEvent('whatsapp.status', getWhatsAppStatus());
      }
    }
  });

  sock.ev.on('messages.upsert', ({ type, messages }) => {
    if (currentGen !== connectionGeneration) return;
    if (!Array.isArray(messages)) return;
    for (const msg of messages) {
      void handleIncomingMessage(sock, msg, type).catch((err) => {
        console.error('[WhatsApp] Incoming message error:', err.message);
      });
    }
  });

  return getWhatsAppStatus();
}

export async function disconnectWhatsAppClient({ actor = 'admin', ipAddress = null } = {}) {
  stopping = true;
  connectionGeneration++;
  clearTimeout(reconnectTimer);

  if (activeSocket) {
    try {
      activeSocket.end(new Error('Manual disconnect'));
    } catch {
      // ignore
    }
    activeSocket = null;
  }

  connectionState = 'DISCONNECTED';
  currentQr = null;
  await removeQrImage();

  recordAuditLog({
    action: 'whatsapp.disconnect',
    actor,
    details: {},
    ipAddress
  });

  emitSocketEvent('whatsapp.disconnected', { reason: 'Manual disconnect' });
  emitSocketEvent('whatsapp.status', getWhatsAppStatus());

  return getWhatsAppStatus();
}

export async function logoutWhatsAppClient({ actor = 'admin', ipAddress = null } = {}) {
  if (logoutPromise) return logoutPromise;

  logoutPromise = (async () => {
    stopping = true;
    const currentLogoutGen = ++connectionGeneration;
    clearTimeout(reconnectTimer);

    if (activeSocket) {
      const sockToClose = activeSocket;
      activeSocket = null;
      try {
        await sockToClose.logout();
      } catch {
        try {
          sockToClose.end(new Error('Logout'));
        } catch {
          // ignore
        }
      }
    }

    // Immediately reflect non-connected state so system is not reported as connected during or after credential wipe
    connectionState = 'DISCONNECTED';
    currentQr = null;
    linkedAccount = null;

    // Clear credentials
    const authDir = path.resolve(envConfig.waAuthDir);
    try {
      await rm(authDir, { recursive: true, force: true });
    } catch (err) {
      console.error('[WhatsApp] Could not clear auth dir on logout:', err.message);
      throw new Error(`Logout failed: Could not clear WhatsApp session directory: ${err.message}`);
    }

    if (currentLogoutGen !== connectionGeneration) {
      return getWhatsAppStatus();
    }

    await removeQrImage();

    recordAuditLog({
      action: 'whatsapp.logout',
      actor,
      details: {},
      ipAddress
    });

    emitSocketEvent('whatsapp.logged_out', { reason: 'Logged out by administrator' });
    emitSocketEvent('whatsapp.status', getWhatsAppStatus());

    return getWhatsAppStatus();
  })().finally(() => {
    logoutPromise = null;
  });

  return logoutPromise;
}

export function getWhatsAppStatus() {
  const waConfig = getWhatsAppConfig();
  return {
    status: connectionState,
    connected: connectionState === 'CONNECTED',
    connectedAt: sessionConnectedAtMs ? new Date(sessionConnectedAtMs).toISOString() : null,
    account: linkedAccount,
    qrAvailable: Boolean(currentQr),
    dryRun: waConfig.whatsappDryRun,
    allowGroups: waConfig.allowGroups
  };
}

export function getWhatsAppQrStatus() {
  return currentQr;
}

export function getWhatsAppQrBuffer() {
  if (!currentQr?.dataUrl) return null;
  const base64Data = currentQr.dataUrl.replace(/^data:image\/png;base64,/, '');
  return Buffer.from(base64Data, 'base64');
}

export function getWhatsAppAccount() {
  return linkedAccount;
}
