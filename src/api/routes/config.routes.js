import { Router } from 'express';
import {
  getRuntimeConfig,
  getAiConfig,
  getWhatsAppConfig,
  getResponseConfig,
  updateCategoryConfig,
  resetCategoryConfig,
  resetAllConfig
} from '../../services/runtime-config-service.js';
import { authenticate } from '../middleware/authenticate.js';

export const configRouter = Router();

configRouter.use(authenticate);

configRouter.get('/', (_req, res) => {
  res.json({
    success: true,
    data: getRuntimeConfig(),
    message: 'Runtime configuration retrieved successfully'
  });
});

const handleUpdateAll = (req, res, next) => {
  try {
    const actor = req.user?.username || 'admin';
    const ipAddress = req.ip;
    const body = req.body || {};

    if (body.ai) updateCategoryConfig('ai', body.ai, { actor, ipAddress });
    if (body.whatsapp) updateCategoryConfig('whatsapp', body.whatsapp, { actor, ipAddress });
    if (body.response) updateCategoryConfig('response', body.response, { actor, ipAddress });
    if (body.api) updateCategoryConfig('api', body.api, { actor, ipAddress });

    res.json({
      success: true,
      data: getRuntimeConfig(),
      message: 'Configuration updated successfully'
    });
  } catch (error) {
    next(error);
  }
};

configRouter.put('/', handleUpdateAll);
configRouter.patch('/', handleUpdateAll);

configRouter.get('/defaults', (_req, res) => {
  res.json({
    success: true,
    data: {
      note: 'Defaults reflect environment configuration or baseline system defaults'
    },
    message: 'Defaults retrieved successfully'
  });
});

configRouter.post('/reset', (req, res, next) => {
  try {
    const actor = req.user?.username || 'admin';
    const category = req.body?.category;
    const updated = category
      ? resetCategoryConfig(category, { actor, ipAddress: req.ip })
      : resetAllConfig({ actor, ipAddress: req.ip });

    res.json({
      success: true,
      data: updated,
      message: `Configuration ${category ? `for ${category}` : 'all'} reset to defaults successfully`
    });
  } catch (error) {
    next(error);
  }
});

configRouter.get('/ai', (_req, res) => {
  res.json({
    success: true,
    data: getAiConfig(),
    message: 'AI configuration retrieved successfully'
  });
});

const handleUpdateAi = (req, res, next) => {
  try {
    const updated = updateCategoryConfig('ai', req.body, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: updated,
      message: 'AI configuration updated successfully'
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_AI_CONFIG',
        message: error.message
      }
    });
  }
};

configRouter.put('/ai', handleUpdateAi);
configRouter.patch('/ai', handleUpdateAi);

configRouter.get('/whatsapp', (_req, res) => {
  res.json({
    success: true,
    data: getWhatsAppConfig(),
    message: 'WhatsApp configuration retrieved successfully'
  });
});

const handleUpdateWhatsApp = (req, res, next) => {
  try {
    const updated = updateCategoryConfig('whatsapp', req.body, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: updated,
      message: 'WhatsApp configuration updated successfully'
    });
  } catch (error) {
    next(error);
  }
};

configRouter.put('/whatsapp', handleUpdateWhatsApp);
configRouter.patch('/whatsapp', handleUpdateWhatsApp);

configRouter.get('/response', (_req, res) => {
  res.json({
    success: true,
    data: getResponseConfig(),
    message: 'Response configuration retrieved successfully'
  });
});

const handleUpdateResponse = (req, res, next) => {
  try {
    const updated = updateCategoryConfig('response', req.body, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: updated,
      message: 'Response configuration updated successfully'
    });
  } catch (error) {
    next(error);
  }
};

configRouter.put('/response', handleUpdateResponse);
configRouter.patch('/response', handleUpdateResponse);
