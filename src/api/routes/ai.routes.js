import { Router } from 'express';
import {
  getModelStatus,
  getAvailableModelsList,
  updateModelConfiguration,
  testProviderConnection,
  testModelCompletion
} from '../../services/model-service.js';
import {
  getProviderCredentials,
  setProviderCredentials
} from '../../services/runtime-config-service.js';
import { getModelHealthSnapshot } from '../../model-health.js';
import { authenticate } from '../middleware/authenticate.js';
import { requireFields } from '../middleware/validate-request.js';

export const aiRouter = Router();

aiRouter.use(authenticate);

aiRouter.get('/provider', (_req, res) => {
  const creds = getProviderCredentials('groq');
  res.json({
    success: true,
    data: {
      provider: 'groq',
      configured: Boolean(creds?.apiKey),
      baseUrl: creds?.baseUrl || 'https://api.groq.com/openai/v1',
      masked: true
    },
    message: 'Provider configuration retrieved successfully'
  });
});

const handleUpdateProvider = (req, res, next) => {
  try {
    const result = setProviderCredentials('groq', {
      apiKey: req.body.apiKey,
      baseUrl: req.body.baseUrl
    }, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: result,
      message: 'Provider credentials updated successfully'
    });
  } catch (error) {
    next(error);
  }
};

aiRouter.put('/provider', requireFields(['apiKey']), handleUpdateProvider);
aiRouter.patch('/provider', requireFields(['apiKey']), handleUpdateProvider);

aiRouter.post('/provider/test', async (req, res, next) => {
  try {
    const result = await testProviderConnection({
      apiKey: req.body?.apiKey,
      baseUrl: req.body?.baseUrl
    });
    res.json({
      success: true,
      data: result,
      message: 'Provider connection test successful'
    });
  } catch (error) {
    res.status(502).json({
      success: false,
      error: {
        code: 'PROVIDER_TEST_FAILED',
        message: error.message
      }
    });
  }
});

aiRouter.get('/models', async (_req, res, next) => {
  try {
    const list = await getAvailableModelsList();
    const status = await getModelStatus();
    res.json({
      success: true,
      data: {
        availableModels: list,
        active: {
          text: status.routing.text,
          image: status.routing.image,
          primaryModel: status.primaryTextModel,
          primaryTextModel: status.primaryTextModel,
          fallbackModels: status.textFallbackModels || [],
          fallbackTextModels: status.textFallbackModels || [],
          visionModel: status.visionModel
        },
        primaryModel: status.primaryTextModel,
        primaryTextModel: status.primaryTextModel,
        fallbackModels: status.textFallbackModels || [],
        fallbackTextModels: status.textFallbackModels || [],
        visionModel: status.visionModel
      },
      message: 'Available models catalog retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

aiRouter.get('/models/status', async (_req, res, next) => {
  try {
    const status = await getModelStatus();
    res.json({
      success: true,
      data: status,
      message: 'Model status retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

aiRouter.get('/models/health', async (_req, res, next) => {
  try {
    const health = await getModelHealthSnapshot();
    res.json({
      success: true,
      data: health,
      message: 'Model health snapshot retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

const handleUpdateModels = (req, res, next) => {
  try {
    const updated = updateModelConfiguration({
      textPrimaryModel: req.body.textPrimaryModel || req.body.primaryModel,
      textFallbackModels: req.body.textFallbackModels !== undefined ? req.body.textFallbackModels : req.body.fallbackModels,
      visionModel: req.body.visionModel
    }, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: updated,
      message: 'Model configuration updated successfully'
    });
  } catch (error) {
    next(error);
  }
};

aiRouter.put('/models', handleUpdateModels);
aiRouter.patch('/models', handleUpdateModels);
aiRouter.post('/models', handleUpdateModels);

aiRouter.post('/models/test', async (req, res, next) => {
  try {
    const result = await testModelCompletion({
      modelId: req.body?.modelId || req.body?.model,
      prompt: req.body?.prompt,
      systemPrompt: req.body?.systemPrompt
    });
    res.json({
      success: true,
      data: result,
      message: 'Model test completed successfully'
    });
  } catch (error) {
    res.status(502).json({
      success: false,
      error: {
        code: 'MODEL_TEST_FAILED',
        message: error.message
      }
    });
  }
});
