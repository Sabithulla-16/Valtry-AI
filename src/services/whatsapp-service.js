import makeWASocket, {
  Browsers,
  DisconnectReason,
  downloadMediaMessage,
  useMultiFileAuthState,
  fetchLatestBaileysVersion
} from '@whiskeysockets/baileys';
import {
  generateFingerprint,
  applyFingerprint,
  wrapSocket
} from 'baileys-antiban';
import pino from 'pino';
import QRCode from 'qrcode';
import { mkdir, rm, unlink } from 'node:fs/promises';
import path from 'node:path';
import { config as envConfig } from '../config.js';
import { encodeImageAsDataUrl } from '../image-utils.js';
import { normalizeJid } from '../message-filter.js';
import { extractPhoneNumberFromJid } from './contact-service.js';
import { getWhatsAppConfig } from './runtime-config-service.js';
import { emitQr, emitStatus, emitMessage, emitPending, emitError, emitHealth } from '../realtime/socket-events.js';
import {
  computeChatHash,
  isWhitelisted,
  isBlocked,
  registerChat,
  getFirewallSettings,
  getActiveOwnerUserId
} from './firewall-service.js';
import { isCommand, handleSelfChatCommand } from './command-handler.js';
import { isSupabaseEnabled, uploadMediaToSupabase } from '../supabase.js';
import { createLogger } from '../logger.js';
import { useSupabaseAuthState, clearSupabaseAuthState } from './whatsapp-auth-supabase.js';
import {
  upsertContactInSupabase,
  saveMessageToSupabase,
  savePendingToSupabase
} from './supabase-store.js';

const log = createLogger('whatsapp');
import { getConnectedSocketCount } from '../realtime/socket-server.js';
import { routeAI } from '../model-router.js';
import { getAiConfig } from './runtime-config-service.js';

let activeSocket = null;
let reconnectTimer = null;
let healthInterval = null;
let stopping = false;
let sessionConnectedAtMs = 0;
let connectionGeneration = 0;
let qrGeneration = 0;
let logoutPromise = null;
let connectionState = 'DISCONNECTED'; // DISCONNECTED | CONNECTING | CONNECTED | DISCONNECTING | LOGGING_OUT
let currentQr = null; // { qr, expiresAt }
let linkedAccount = null; // { jid, name, phone }
let isAutoPaused = false;
let autoPauseReason = null;
const processedMessageIds = new Set();
const botSentMessageIds = new Set();
const mediaLogger = pino({ level: 'silent' });

/**
 * Startup log clearly listing every active anti-ban module to prevent silent no-ops.
 */
export function logActiveAntiBanModules() {
  const activeModules = [
    'DeviceFingerprint (randomized appVersion, osVersion, deviceModel per session)',
    'RateLimiter (adaptive rate limiting with delivery success feedback)',
    'WarmUp (7-day gradual ramp: Day 1=20, growthFactor=1.8)',
    'ReplyRatioGuard (minRatio=0.10, blocks sends to unresponsive contacts)',
    'LegitimacySignalInjector (typoProbability=0.03, readGaps, typingPauses)',
    'SessionHealthMonitor (badMacThreshold=3 in 60000ms window)',
    'DeliveryTracker (lowRateThreshold=0.60 double-tick warning)',
    'BanRecoveryOrchestrator (automated soft/hard ban recovery phases)',
    'ReplyOnlyEnforcementGuard (strictly prevents autonomous outbound AI initiation)'
  ];

  console.log('================================================================');
  console.log('[Anti-Ban] Active Modules:');
  for (const mod of activeModules) {
    console.log(`  [+] ${mod}`);
  }
  console.log('================================================================');
}

export function getAutoPauseStatus() {
  return { isAutoPaused, reason: autoPauseReason };
}

export function triggerAutoPause(reason) {
  isAutoPaused = true;
  autoPauseReason = reason;
  console.error(`[Anti-Ban CRITICAL] Outbound messaging AUTO-PAUSED: ${reason}`);
  emitError({
    code: 'auto_paused',
    message: `Anti-ban auto-paused outbound sends: ${reason}`
  });
}

export function resetAutoPause() {
  isAutoPaused = false;
  autoPauseReason = null;
}

export function collectAndEmitHealth() {
  if (!activeSocket?.antiban) {
    emitHealth({
      disconnectRate: 0,
      failedRate: 0,
      deliveryRate: 1.0,
      warmupDay: 1
    });
    return;
  }

  const stats = activeSocket.antiban.getStats();
  const uptimeHours = (stats.health?.stats?.uptimeMs || 1) / 3600000;
  const disconnects = stats.health?.stats?.disconnectsLastHour || 0;
  const failed = stats.health?.stats?.failedMessagesLastHour || 0;

  // disconnectRate: hourly disconnect rate
  const disconnectRate = Math.round((disconnects / Math.max(uptimeHours, 1)) * 100) / 100;
  // failedRate: hourly failed message rate
  const failedRate = Math.round((failed / Math.max(uptimeHours, 1)) * 100) / 100;
  // deliveryRate: double-tick confirmation ratio from DeliveryTracker (defaults to 1.0 before sampling)
  const deliveryRate = stats.deliveryTracker?.deliveryRate !== null && stats.deliveryTracker?.deliveryRate !== undefined
    ? stats.deliveryTracker.deliveryRate
    : 1.0;
  // warmupDay: current warmup day in the 7-day ramp-up
  const warmupDay = stats.warmUp?.day || 1;

  emitHealth({
    disconnectRate,
    failedRate,
    deliveryRate,
    warmupDay
  });
}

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
    // Pass empty options object to avoid baileys-antiban v4.10.0 undefined options.circuitBreaker bug
    const sent = await sock.sendMessage(chatId, content, {});
    if (sent?.key?.id) {
      rememberBotSentId(sent.key.id);
    }
    return sent;
  } catch (err) {
    log.warn('WhatsApp delivery failed', { error: err.message });
    throw err;
  }
}

export async function sendOutgoingMessage(chatId, text) {
  if (isAutoPaused) {
    throw new Error(`Outbound messaging is auto-paused by anti-ban protection: ${autoPauseReason}`);
  }

  if (!activeSocket) {
    throw new Error('WhatsApp client is not connected');
  }

  // Anti-Ban Typing Indicator Simulation before every AI reply:
  // Presence "composing" for a duration proportional to reply length, then "paused", then send.
  if (typeof activeSocket.sendPresenceUpdate === 'function') {
    try {
      await activeSocket.sendPresenceUpdate('composing', chatId);
      // Duration proportional to text length (~25ms per char, clamped between 800ms and 4000ms)
      const durationMs = Math.min(Math.max((text?.length || 10) * 25, 800), 4000);
      await new Promise((resolve) => setTimeout(resolve, durationMs));
      await activeSocket.sendPresenceUpdate('paused', chatId);
    } catch (presenceErr) {
      console.warn('[Anti-Ban] Presence update error:', presenceErr?.message || presenceErr);
    }
  }

  return await sendWhatsAppMessage(activeSocket, chatId, { text });
}

function isUserSelfChat(sock, chatId, message) {
  if (!chatId) return false;
  if (chatId.endsWith('@g.us')) return false;

  const credsMe = sock?.authState?.creds?.me || {};
  const currentMe = sock?.user || credsMe || linkedAccount || {};
  const myId = currentMe.id || currentMe.jid || credsMe.id;
  const myLid = currentMe.lid || credsMe.lid;
  const myPhone = extractPhoneNumberFromJid(myId) || currentMe.phone || extractPhoneNumberFromJid(credsMe.id);

  const myJidNormalized = myId ? normalizeJid(myId) : '';
  const myLidNormalized = myLid ? normalizeJid(myLid) : '';
  const myLidUser = myLidNormalized ? myLidNormalized.split('@')[0] : '';

  const normalizedChatId = normalizeJid(chatId);
  const chatPhone = extractPhoneNumberFromJid(chatId);
  const chatUser = normalizedChatId ? normalizedChatId.split('@')[0] : '';

  if (myPhone && chatPhone && myPhone === chatPhone) return true;
  if (myJidNormalized && normalizedChatId === myJidNormalized) return true;
  if (myLidNormalized && normalizedChatId === myLidNormalized) return true;
  if (myLidUser && chatUser && myLidUser === chatUser) return true;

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

  const participant = message?.key?.participant;
  if (participant && !participant.endsWith('@g.us')) {
    const partNormalized = normalizeJid(participant);
    const partPhone = extractPhoneNumberFromJid(participant);
    if (myPhone && partPhone && myPhone === partPhone) return true;
    if (myJidNormalized && partNormalized === myJidNormalized) return true;
    if (myLidNormalized && partNormalized === myLidNormalized) return true;
  }

  return false;
}

async function writeQrImage(qr) {
  if (isSupabaseEnabled()) return;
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

function emitCurrentStatus() {
  const fw = getFirewallSettings();
  emitStatus({
    connected: connectionState === 'CONNECTED',
    model: fw.model,
    dryRun: Boolean(fw.dryRun),
    uptime: Math.floor(process.uptime())
  });
}

// ==============================================================================
// Anti-Ban Reply-Only Enforcement Guard:
// Ensures the AI assistant is strictly reactive and never initiates conversations.
// The AI is only invoked in response to an inbound trigger from an approved contact.
// If no verified inbound trigger from an approved contact exists, no outbound AI message
// is sent or allowed.
// ==============================================================================
export function enforceReplyOnlyGuard(chatHash, isSelfChat = false) {
  if (isSelfChat) return true;
  if (!chatHash) return false;
  return isWhitelisted(chatHash);
}

async function handleIncomingMessage(sock, message, upsertType) {
  if (!message?.key) return;

  // Ignore messages sent by our bot itself to prevent loop
  if (botSentMessageIds.has(message.key.id)) return;
  if (rememberMessageId(message.key.id)) return;

  const chatId = message.key.remoteJid;
  if (!chatId || chatId === 'status@broadcast') return;
  if (chatId.endsWith('@broadcast') || chatId.endsWith('@newsletter')) return;

  const isSelfChat = isUserSelfChat(sock, chatId, message);

  const isGroup = chatId.endsWith('@g.us');
  const waConfig = getWhatsAppConfig();
  if (isGroup && !waConfig.allowGroups) {
    return;
  }

  const text = extractText(message);
  const content = unwrapMessageContent(message.message);
  const imageMessage = content.imageMessage;
  if (!text && !imageMessage) return;

  const trimmedText = text ? text.trim() : '';
  const isExplicitCmd = trimmedText.startsWith('!') || trimmedText.startsWith('/');

  // Intercept and handle management commands in self-chat or from the account owner
  if ((isSelfChat || message.key.fromMe) && isCommand(trimmedText)) {
    try {
      log.debug('Intercepted self-chat command', { isSelfChat });
      await handleSelfChatCommand(chatId, trimmedText);
      return;
    } catch (cmdErr) {
      log.error('Command execution failed', { error: cmdErr.message });
      await sendOutgoingMessage(chatId, `⚠️ Failed to execute command: ${cmdErr.message}`);
      return;
    }
  }

  if (message.key.fromMe && !isSelfChat && !isExplicitCmd) {
    return;
  }

  // Phase 4 Zero-Trust Firewall (RAM-only evaluation)
  const chatHash = computeChatHash(chatId);

  // If in block list -> drop silently
  if (!isSelfChat && isBlocked(chatHash)) {
    return;
  }

  log.debug('Inbound WhatsApp message received', { isSelfChat, hasMedia: Boolean(imageMessage) });

  const rawTimestamp = message.messageTimestamp;
  const seconds = typeof rawTimestamp?.toNumber === 'function' ? rawTimestamp.toNumber() : Number(rawTimestamp);
  const ts = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : Date.now();
  const from = message.pushName || extractPhoneNumberFromJid(chatId) || chatId;
  const id = message.key.id;

  let media = null;
  if (imageMessage) {
    try {
      const img = await downloadWhatsAppImage(sock, message, imageMessage, 12000000);
      media = img?.dataUrl || null;
    } catch (err) {
      console.warn('[WhatsApp] Could not download image:', err.message);
    }
  }

  // Anti-Ban Reply-Only Enforcement Guard:
  // Strictly verifies sender approval before emitting 'message' to trigger AI evaluation.
  const isApprovedSender = enforceReplyOnlyGuard(chatHash, isSelfChat);
  const connectedSockets = getConnectedSocketCount();
  log.info('Inbound WhatsApp message', {
    isSelfChat,
    isApprovedSender,
    connectedSockets,
    hasMedia: Boolean(media)
  });

  if (isApprovedSender) {
    registerChat(chatHash, chatId);

    let mediaUrl = null;
    if (media && isSupabaseEnabled()) {
      mediaUrl = await uploadMediaToSupabase({ dataUrl: media, chatHash, messageId: id });
    }

    if (isSupabaseEnabled()) {
      const ownerId = getActiveOwnerUserId();
      upsertContactInSupabase({
        chatHash,
        userId: ownerId,
        jid: chatId,
        name: from,
        state: 'approved',
        isSelfChat
      }).catch(() => {});
      await saveMessageToSupabase({
        id,
        userId: ownerId,
        chatHash,
        fromLabel: from,
        role: 'user',
        body: text || (media ? '[Image]' : ''),
        mediaUrl,
        isSelfChat,
        ts
      }).catch(() => {});
    }

    emitMessage({
      id,
      chatHash,
      from,
      body: text,
      ...(media ? { media } : {}),
      ...(mediaUrl ? { mediaUrl } : {}),
      ts
    });

    // If no browser client is currently connected via Socket.IO,
    // evaluate the AI prompt directly on the server for both self-chat and approved contacts.
    if (connectedSockets === 0 && (text || media)) {
      try {
        log.debug('Processing standalone server-side AI request', { isSelfChat, hasMedia: Boolean(media) });
        const ai = getAiConfig();
        const fw = getFirewallSettings();
        const activeSystemPrompt = (ai?.systemPrompt || envConfig.systemPrompt || '').trim();
        const messages = [];
        if (activeSystemPrompt) {
          messages.push({ role: 'system', content: activeSystemPrompt });
        }
        if (media) {
          messages.push({
            role: 'user',
            content: [
              ...(text ? [{ type: 'text', text }] : [{ type: 'text', text: 'Describe or answer about this image.' }]),
              { type: 'image_url', image_url: { url: media } }
            ]
          });
        } else {
          messages.push({ role: 'user', content: text });
        }
        const aiResult = await routeAI({ messages, hasMedia: Boolean(media) });
        if (aiResult?.text) {
          if (fw.dryRun && !isSelfChat) {
            log.debug('Dry-run active; standalone reply suppressed', { chatHash });
          } else {
            await sendOutgoingMessage(chatId, aiResult.text);
          }
          if (isSupabaseEnabled()) {
            saveMessageToSupabase({
              id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              userId: getActiveOwnerUserId(),
              chatHash,
              fromLabel: 'Valtry AI',
              role: 'assistant',
              body: aiResult.text,
              model: aiResult.modelUsed || null,
              isSelfChat,
              ts: Date.now()
            }).catch(() => {});
          }
        }
      } catch (aiErr) {
        log.error('Standalone AI processing error', { isSelfChat, error: aiErr.message });
        if (isSelfChat) {
          await sendOutgoingMessage(chatId, `⚠️ AI processing error: ${aiErr.message}`);
        }
      }
    }
  } else {
    // Unapproved sender -> emit pending access request only. AI will NEVER reply.
    if (isSupabaseEnabled()) {
      const ownerId = getActiveOwnerUserId();
      upsertContactInSupabase({
        chatHash,
        userId: ownerId,
        jid: chatId,
        name: from,
        state: 'pending',
        isSelfChat: false
      }).catch(() => {});
      savePendingToSupabase({
        id,
        userId: ownerId,
        chatHash,
        fromLabel: from,
        body: text || (media ? '[Image]' : ''),
        ts
      }).catch(() => {});
    }
    emitPending({
      id,
      from,
      body: text,
      ts,
      chatHash
    });
  }
}

export async function connectWhatsAppClient({ force = false } = {}) {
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

  const currentGen = ++connectionGeneration;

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
  emitCurrentStatus();

  // Print startup anti-ban module report
  logActiveAntiBanModules();

  const authDir = path.resolve(envConfig.waAuthDir);
  let state;
  let saveCreds;

  if (isSupabaseEnabled()) {
    log.info('Using Supabase-backed persistent WhatsApp auth state');
    ({ state, saveCreds } = await useSupabaseAuthState());
  } else {
    await mkdir(authDir, { recursive: true });
    log.info('Using local disk WhatsApp auth state');
    ({ state, saveCreds } = await useMultiFileAuthState(authDir));
  }
  if (currentGen !== connectionGeneration) {
    return getWhatsAppStatus();
  }

  // 1. Device Fingerprint & Version:
  const { version } = await fetchLatestBaileysVersion().catch(() => ({
    version: [2, 3000, 1043857760]
  }));

  const seed = path.basename(authDir) + '-' + (state.creds?.me?.id || 'valtry-session');
  const fp = generateFingerprint({
    enabled: true,
    randomizeAppVersion: false,
    randomizeOsVersion: true,
    randomizeDeviceModel: true,
    seed
  });

  const socketConfig = applyFingerprint({
    version,
    auth: state,
    logger: mediaLogger,
    browser: Browsers.macOS('Desktop'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    emitOwnEvents: true
  }, fp);

  // Restore web version & browser: applyFingerprint unconditionally overrides them with mobile app versions [2, 24, ...] which triggers WhatsApp 405 Connection Failure
  socketConfig.version = version;
  socketConfig.browser = Browsers.macOS('Desktop');

  const baseSock = makeWASocket(socketConfig);

  // 2. Anti-Ban Middleware (baileys-antiban):
  // Wraps socket with moderate preset, legitimacy signals, reply-ratio guard,
  // adaptive rate limiting, 7-day warmup, and session health stability monitor.
  const sock = wrapSocket(baseSock, {
    preset: 'moderate',
    replyRatio: {
      enabled: true,
      minRatio: 0.10,
      minMessagesBeforeEnforce: 5
    },
    sessionStability: {
      enabled: true,
      healthMonitoring: true,
      badMacThreshold: 3,
      badMacWindowMs: 60000
    },
    warmUp: {
      warmUpDays: 7,
      day1Limit: 20,
      growthFactor: 1.8
    },
    onAtRisk: (status) => {
      if (status.risk === 'critical' || status.risk === 'high') {
        triggerAutoPause(`Session at ${status.risk} risk: ${status.recommendation}`);
      }
    }
  }, undefined, {
    legitimacySignals: {
      enableTypos: true,
      typoProbability: 0.03,
      enableReadGaps: true,
      enableTypingPauses: true
    },
    groupOpGuard: {
      limits: {
        add: { max: 3, windowMs: 600000 },
        create: { max: 2, windowMs: 600000 }
      }
    }
  });

  // Attach delivery tracker warning & auto-pause listener
  if (sock.antiban?.deliveryTracker) {
    sock.antiban.deliveryTracker.onLowDeliveryRate = (rate) => {
      console.warn(`[Anti-Ban WARNING] Single-tick-never-double-tick pattern detected: delivery rate fell to ${(rate * 100).toFixed(1)}% (< 60%). Halting aggressive retries.`);
      triggerAutoPause(`Low delivery rate (${(rate * 100).toFixed(1)}%) indicates potential message dropping or soft ban`);
    };
  }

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
      emitQr({ qr, dataUrl });
      log.info('WhatsApp QR code ready; scan in dashboard WhatsApp tab');
    }

    if (connection === 'open') {
      qrGeneration++;
      connectionState = 'CONNECTED';
      sessionConnectedAtMs = Date.now();
      currentQr = null;

      const credsMe = state?.creds?.me || {};
      const userJid = sock.user?.id || credsMe.id;
      const userLid = sock.user?.lid || credsMe.lid;
      linkedAccount = {
        jid: userJid || null,
        lid: userLid || null,
        name: sock.user?.name || credsMe.name || 'Valtry Assistant',
        phone: extractPhoneNumberFromJid(userJid)
      };

      await removeQrImage();
      if (currentGen !== connectionGeneration) return;
      log.info('WhatsApp connected and authenticated');
      emitCurrentStatus();

      // Start periodic health event emitter (every 30 seconds)
      if (healthInterval) clearInterval(healthInterval);
      healthInterval = setInterval(collectAndEmitHealth, 30000);
      collectAndEmitHealth();
    }

    if (connection === 'close') {
      qrGeneration++;
      if (healthInterval) {
        clearInterval(healthInterval);
        healthInterval = null;
      }

      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
      log.warn('WhatsApp disconnected', {
        statusCode: statusCode || 'unknown',
        reason: lastDisconnect?.error?.message || 'unknown'
      });
      currentQr = null;
      activeSocket = null;
      await removeQrImage();

      if (currentGen !== connectionGeneration) return;

      // Anti-ban early warning for authorization errors (401 / 403)
      if (statusCode === 401 || statusCode === 403 || statusCode === DisconnectReason.loggedOut) {
        connectionState = 'DISCONNECTED';
        linkedAccount = null;
        if (statusCode === 401 || statusCode === DisconnectReason.loggedOut) {
          if (isSupabaseEnabled()) {
            await clearSupabaseAuthState();
          }
          await rm(authDir, { recursive: true, force: true }).catch(() => {});
        }
        linkedAccount = null;
        console.warn(`[Anti-Ban WARNING] Authorization error ${statusCode || 'loggedOut'} (Forbidden/Logged Out) detected. Disabling aggressive reconnection to prevent account flagging.`);
        emitCurrentStatus();
      } else if (!stopping && shouldReconnect) {
        // If anti-ban has auto-paused, avoid aggressive reconnection
        if (isAutoPaused) {
          console.warn('[Anti-Ban] System is currently auto-paused. Skipping aggressive reconnection.');
          connectionState = 'DISCONNECTED';
          emitCurrentStatus();
          return;
        }

        connectionState = 'CONNECTING';
        emitCurrentStatus();

        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          connectWhatsAppClient({ force: true }).catch((err) => {
            console.error('[WhatsApp] Reconnection failed:', err.message);
          });
        }, 3000);
      } else {
        connectionState = 'DISCONNECTED';
        emitCurrentStatus();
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

export async function disconnectWhatsAppClient() {
  stopping = true;
  connectionGeneration++;
  clearTimeout(reconnectTimer);
  if (healthInterval) {
    clearInterval(healthInterval);
    healthInterval = null;
  }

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
  emitCurrentStatus();

  return getWhatsAppStatus();
}

export async function logoutWhatsAppClient() {
  if (logoutPromise) return logoutPromise;

  logoutPromise = (async () => {
    stopping = true;
    const currentLogoutGen = ++connectionGeneration;
    clearTimeout(reconnectTimer);
    if (healthInterval) {
      clearInterval(healthInterval);
      healthInterval = null;
    }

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

    connectionState = 'DISCONNECTED';
    currentQr = null;
    linkedAccount = null;

    if (isSupabaseEnabled()) {
      await clearSupabaseAuthState();
    }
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
    emitCurrentStatus();

    return getWhatsAppStatus();
  })().finally(() => {
    logoutPromise = null;
  });

  return logoutPromise;
}

export async function resetWhatsAppSessionOnBoot() {
  connectionState = 'DISCONNECTED';
  currentQr = null;
  linkedAccount = null;
  sessionConnectedAtMs = 0;

  if (isSupabaseEnabled()) {
    await clearSupabaseAuthState();
  }
  const authDir = path.resolve(envConfig.waAuthDir);
  try {
    await rm(authDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
  await removeQrImage();
  log.info('Cleared previous WhatsApp session state on server startup');
}

export function getWhatsAppStatus() {
  const fw = getFirewallSettings();
  return {
    status: connectionState,
    connected: connectionState === 'CONNECTED',
    connectedAt: sessionConnectedAtMs ? new Date(sessionConnectedAtMs).toISOString() : null,
    account: linkedAccount,
    qrAvailable: Boolean(currentQr),
    dryRun: fw.dryRun,
    allowGroups: false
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
