import { Router } from 'express';
import {
  getSystemHealth,
  getSystemInfo
} from '../../services/dashboard-service.js';
import { authenticate } from '../middleware/authenticate.js';

export const systemRouter = Router();

// /system/status is public lightweight status ping
systemRouter.get('/status', async (_req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      service: 'valtry-whatsapp-ai',
      timestamp: new Date().toISOString()
    },
    message: 'System operational'
  });
});

// /system/health and /system/info require administrator authentication
systemRouter.get('/health', authenticate, async (_req, res, next) => {
  try {
    const health = await getSystemHealth();
    res.json({
      success: true,
      data: health,
      message: 'System health retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

systemRouter.get('/info', authenticate, (_req, res) => {
  res.json({
    success: true,
    data: getSystemInfo(),
    message: 'System information retrieved successfully'
  });
});
