import http from 'node:http';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual } from 'node:crypto';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';

import { config } from './config.js';
import { assertSecurityKeys } from './security/crypto-store.js';
import { initializeDatabase, closeDatabase } from './database/database.js';
import { initializeMemoryStore, getMemoryStats } from './memory-store.js';
import {
  initializeRuntimeConfig,
  getRuntimeConfig
} from './services/runtime-config-service.js';
import { migrateEnvAllowlist } from './services/contact-service.js';
import { getOrCreateSetupSecret, displaySetupBannerIfNeeded } from './services/auth-service.js';
import {
  connectWhatsAppClient,
  disconnectWhatsAppClient,
  getWhatsAppStatus
} from './services/whatsapp-service.js';
import { initializeSocketServer } from './realtime/socket-server.js';

import {
  replyInConversation,
  resetConversation
} from './conversation-service.js';
import { getModelHealthSnapshot } from './model-health.js';
import { getTextModelChain, getVisionModel } from './model-registry.js';

// API Routes
import { authRouter } from './api/routes/auth.routes.js';
import { whatsappRouter } from './api/routes/whatsapp.routes.js';
import { contactsRouter } from './api/routes/contacts.routes.js';
import { configRouter } from './api/routes/config.routes.js';
import { aiRouter } from './api/routes/ai.routes.js';
import { conversationsRouter } from './api/routes/conversations.routes.js';
import { memoryRouter } from './api/routes/memory.routes.js';
import { dashboardRouter } from './api/routes/dashboard.routes.js';
import { systemRouter } from './api/routes/system.routes.js';

// Middleware
import { errorHandler } from './api/middleware/error-handler.js';

export const app = express();
export const server = http.createServer(app);

// Fail closed: assert cryptographic keys before accepting any traffic
assertSecurityKeys();

// Initialize database, migrations, runtime settings and encrypted memory
await initializeDatabase();
await initializeMemoryStore();
initializeRuntimeConfig();
migrateEnvAllowlist();
await displaySetupBannerIfNeeded();

console.log('[Security] Cryptographic store initialized (AES-256-GCM + HMAC-SHA-256).');
console.log('[Database] SQLite persistence initialized with migrations and WAL mode.');

// Initialize Socket.IO
const socketIo = initializeSocketServer(server, getRuntimeConfig().api?.corsAllowedOrigins || ['*']);

// Request parsing & CORS
app.use(express.json({ limit: '2mb' }));

app.use((req, res, next) => {
  const allowed = getRuntimeConfig().api?.corsAllowedOrigins || ['*'];
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');

  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else if (allowed.includes('*')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Swagger UI Documentation
try {
  const specPath = path.resolve(process.cwd(), 'docs', 'openapi.yaml');
  const yamlText = await readFile(specPath, 'utf8');
  const openApiDoc = YAML.parse(yamlText);
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDoc));
} catch (err) {
  console.warn('[Docs] Swagger UI could not load openapi.yaml:', err.message);
}

// Serve static admin UI dashboard
app.use(express.static(path.resolve(process.cwd(), 'public')));

// Legacy Local API Key Check
function checkLocalApiKey(req, res, next) {
  if (!config.localApiKey) {
    return res.status(403).json({
      error: 'LOCAL_API_KEY is not configured on this host. Legacy API endpoints are disabled.'
    });
  }

  const authHeader = req.get('authorization') || '';
  const expectedAuth = `Bearer ${config.localApiKey}`;
  const suppliedBuf = Buffer.from(authHeader, 'utf8');
  const expectedBuf = Buffer.from(expectedAuth, 'utf8');

  if (suppliedBuf.length !== expectedBuf.length || !timingSafeEqual(suppliedBuf, expectedBuf)) {
    return res.status(401).json({ error: 'Unauthorized: Invalid local API key' });
  }

  next();
}

function getConversationId(value) {
  const supplied = typeof value === 'string' ? value.trim() : 'local-default';
  if (!supplied || supplied.length > 150) {
    throw new Error('conversationId must contain between 1 and 150 characters');
  }
  return `api:${supplied}`;
}

// Legacy routes (preserved for compatibility)
app.get('/health', (_req, res) => {
  const wa = getWhatsAppStatus();
  res.json({
    status: 'ok',
    service: 'valtry-whatsapp-ai',
    provider: 'groq',
    textPrimaryModel: config.textPrimaryModel,
    textFallbackModels: getTextModelChain().slice(1),
    visionModel: getVisionModel(),
    whatsappAdapter: 'baileys',
    whatsappEnabled: wa.connected,
    whatsappDryRun: wa.dryRun,
    whatsappDiscoveryMode: false
  });
});

app.get('/api/models/status', checkLocalApiKey, async (_req, res) => {
  try {
    res.json({
      routing: {
        text: getTextModelChain(),
        image: [getVisionModel()]
      },
      health: await getModelHealthSnapshot()
    });
  } catch (error) {
    console.error('[Model health]', error.message);
    res.status(500).json({ error: 'Could not read model health' });
  }
});

app.get('/api/memory/stats', checkLocalApiKey, async (_req, res) => {
  try {
    res.json(await getMemoryStats());
  } catch {
    res.status(500).json({ error: 'Could not read memory statistics' });
  }
});

app.post('/api/chat', checkLocalApiKey, async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) return res.status(400).json({ error: 'text is required' });
  if (text.length > 10000) return res.status(413).json({ error: 'Message is too long' });

  let conversationId;
  try {
    conversationId = getConversationId(req.body?.conversationId);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  try {
    const result = await replyInConversation({ conversationId, text });
    res.json({
      ...result,
      provider: 'groq'
    });
  } catch (error) {
    console.error('[Model router]', error.message);
    res.status(502).json({ error: 'AI request failed', detail: error.message });
  }
});

app.post('/api/chat/reset', checkLocalApiKey, async (req, res) => {
  try {
    const conversationId = getConversationId(req.body?.conversationId);
    res.json(await resetConversation(conversationId));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Modular REST API v1 Routes
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/whatsapp', whatsappRouter);
app.use('/api/v1/contacts', contactsRouter);
app.use('/api/v1/config', configRouter);
app.use('/api/v1/ai', aiRouter);
app.use('/api/v1/conversations', conversationsRouter);
app.use('/api/v1/memory', memoryRouter);
app.use('/api/v1/dashboard', dashboardRouter);
app.use('/api/v1/system', systemRouter);

// Centralized error handler
app.use(errorHandler);

// Start server if run directly
const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMainModule) {
  const port = config.port;
  const host = config.host;

  server.listen(port, host, async () => {
    console.log(`Valtry WhatsApp AI API: http://${host}:${port}`);
    console.log(`Interactive API Docs: http://${host}:${port}/api/docs`);
    console.log(`WebSocket endpoint: ws://${host}:${port}`);
    console.log(`AI primary model: ${getTextModelChain()[0]}`);
    console.log(`Text fallbacks: ${getTextModelChain().slice(1).join(' -> ') || 'none'}`);
    console.log(`Vision model: ${getVisionModel()}`);

    const runtimeCfg = getRuntimeConfig();
    if (runtimeCfg.whatsapp.whatsappAutoStart) {
      try {
        console.log('[WhatsApp] Auto-start enabled. Initiating WhatsApp client...');
        await connectWhatsAppClient();
      } catch (err) {
        console.error('[WhatsApp] Auto-start failed:', err.message);
      }
    } else {
      console.log('[WhatsApp] Auto-start is disabled. Start via Flutter API /api/v1/whatsapp/connect.');
    }
  });
}

let isShuttingDown = false;

async function shutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log('\nGracefully shutting down...');
  try {
    await disconnectWhatsAppClient();
  } catch {
    // ignore
  }
  try {
    closeDatabase();
  } catch {
    // ignore
  }

  await new Promise((resolve) => {
    let closed = 0;
    const finish = () => {
      closed++;
      if (closed >= 2) resolve();
    };

    if (socketIo && typeof socketIo.close === 'function') {
      socketIo.close(() => finish());
    } else {
      finish();
    }

    if (server.listening) {
      server.close(() => finish());
    } else {
      finish();
    }

    // Safeguard timeout
    setTimeout(resolve, 3000);
  });

  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
