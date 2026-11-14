import { Router } from 'express';
import {
  connectWhatsAppClient,
  disconnectWhatsAppClient,
  logoutWhatsAppClient,
  getWhatsAppStatus,
  getWhatsAppAccount,
  getWhatsAppQrStatus,
  getWhatsAppQrBuffer
} from '../../services/whatsapp-service.js';
import { authenticate } from '../middleware/authenticate.js';
import fs from 'node:fs';
import path from 'node:path';
import { config as envConfig } from '../../config.js';

export const whatsappRouter = Router();

whatsappRouter.use(authenticate);

whatsappRouter.get('/qr-image', (_req, res) => {
  const buf = getWhatsAppQrBuffer();
  if (buf) {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    return res.end(buf);
  }
  const filePath = path.resolve(envConfig.waQrImagePath);
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const stream = fs.createReadStream(filePath);
    stream.on('error', (err) => {
      if (!res.headersSent) {
        res.status(404).json({ success: false, message: 'QR image no longer available' });
      } else {
        res.destroy(err);
      }
    });
    return stream.pipe(res);
  }
  res.status(404).json({ success: false, message: 'No QR code currently active' });
});

whatsappRouter.get('/status', (_req, res) => {
  res.json({
    success: true,
    data: getWhatsAppStatus(),
    message: 'WhatsApp status retrieved successfully'
  });
});

whatsappRouter.post('/connect', async (_req, res, next) => {
  try {
    const status = await connectWhatsAppClient({ force: true });
    res.json({
      success: true,
      data: status,
      message: 'WhatsApp connection initiated'
    });
  } catch (error) {
    next(error);
  }
});

whatsappRouter.post('/disconnect', async (req, res, next) => {
  try {
    const status = await disconnectWhatsAppClient({
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: status,
      message: 'WhatsApp disconnected successfully'
    });
  } catch (error) {
    next(error);
  }
});

whatsappRouter.post('/logout', async (req, res, next) => {
  try {
    const status = await logoutWhatsAppClient({
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: status,
      message: 'WhatsApp logged out successfully'
    });
  } catch (error) {
    next(error);
  }
});

whatsappRouter.get('/account', (_req, res) => {
  res.json({
    success: true,
    data: getWhatsAppAccount(),
    message: 'WhatsApp account retrieved successfully'
  });
});

whatsappRouter.get('/qr-status', (_req, res) => {
  res.json({
    success: true,
    data: getWhatsAppQrStatus(),
    message: 'WhatsApp QR status retrieved successfully'
  });
});
