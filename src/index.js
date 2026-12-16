import http from 'node:http';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';

import { config } from './config.js';
import {
  initializeRuntimeConfig,
  hydrateRuntimeConfigFromSupabase,
  getRuntimeConfig
} from './services/runtime-config-service.js';
import { displaySetupBannerIfNeeded, hydrateAuthFromSupabase } from './services/auth-service.js';
import { hydrateFirewallFromSupabase } from './services/firewall-service.js';
import { hydrateAuditFromSupabase } from './services/audit-service.js';
import { isSupabaseEnabled, ensureStorageBucket } from './supabase.js';
import {
  connectWhatsAppClient,
  disconnectWhatsAppClient,
  getWhatsAppStatus,
  logActiveAntiBanModules,
  resetWhatsAppSessionOnBoot
} from './services/whatsapp-service.js';
import { initializeSocketServer } from './realtime/socket-server.js';
import { getTextModelChain, getVisionModel } from './model-registry.js';

// API Routes
import { authRouter } from './api/routes/auth.routes.js';
import { whatsappRouter } from './api/routes/whatsapp.routes.js';
import { configRouter } from './api/routes/config.routes.js';
import { aiRouter } from './api/routes/ai.routes.js';
import { dataRouter } from './api/routes/data.routes.js';

// Middleware
import { errorHandler, notFoundHandler } from './api/middleware/error-handler.js';
import { createLogger } from './logger.js';

const log = createLogger('server');

export const app = express();
export const server = http.createServer(app);

// Initialize in-memory runtime settings & hydrate from Supabase if configured
initializeRuntimeConfig();
await Promise.all([
  hydrateRuntimeConfigFromSupabase(),
  hydrateAuthFromSupabase(),
  hydrateFirewallFromSupabase(),
  hydrateAuditFromSupabase(),
  ensureStorageBucket()
]);
logActiveAntiBanModules();
await displaySetupBannerIfNeeded();

// Initialize Socket.IO
const socketIo = initializeSocketServer(server, getRuntimeConfig().api?.corsAllowedOrigins || ['*']);

// Request parsing & CORS
app.use(express.json({ limit: '2mb' }));

app.use((req, res, next) => {
  const rawAllowed = getRuntimeConfig().api?.corsAllowedOrigins || ['*'];
  const allowed = rawAllowed.map((o) => String(o).trim().replace(/\/+$/, ''));
  const origin = req.headers.origin ? String(req.headers.origin).replace(/\/+$/, '') : '';
  res.setHeader('Vary', 'Origin');

  if (origin && (allowed.includes('*') || allowed.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else if (allowed.includes('*')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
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
  log.warn('Swagger UI could not load openapi.yaml', { error: err.message });
}

// Serve static admin UI dashboard
app.use(express.static(path.resolve(process.cwd(), 'public')));

// Health check endpoints
function handleHealthCheck(_req, res) {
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
    whatsappDiscoveryMode: false,
    supabaseEnabled: isSupabaseEnabled()
  });
}

app.get('/health', handleHealthCheck);
app.get('/api/health', handleHealthCheck);

// REST API v1 Routes
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/whatsapp', whatsappRouter);
app.use('/api/v1/config', configRouter);
app.use('/api/v1/ai', aiRouter);
app.use('/api/v1/data', dataRouter);

// 404 handler for unknown API routes & centralized error handler
app.use('/api', notFoundHandler);
app.use(errorHandler);

process.on('unhandledRejection', (reason) => {
  log.error('Unhandled promise rejection', {
    error: reason instanceof Error ? reason.message : String(reason)
  });
});

process.on('uncaughtException', (err) => {
  log.error('Uncaught exception', { error: err.message });
  shutdown().finally(() => process.exit(1));
});

// Start server if run directly
const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isMainModule) {
  const port = config.port;
  const host = config.host;

  server.listen(port, host, async () => {
    log.info('Server listening', {
      host,
      port,
      supabaseEnabled: isSupabaseEnabled(),
      primaryModel: getTextModelChain()[0],
      visionModel: getVisionModel()
    });

    await resetWhatsAppSessionOnBoot();

    const runtimeCfg = getRuntimeConfig();
    if (runtimeCfg.whatsapp.whatsappAutoStart) {
      try {
        log.info('Auto-starting WhatsApp client');
        await connectWhatsAppClient();
      } catch (err) {
        log.error('WhatsApp auto-start failed', { error: err.message });
      }
    }
  });
}

let isShuttingDown = false;

async function shutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  log.info('Gracefully shutting down');
  try {
    await disconnectWhatsAppClient();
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
