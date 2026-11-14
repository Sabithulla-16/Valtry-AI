import { Router } from 'express';
import {
  listConversations,
  getConversationDetails,
  getConversationMessages,
  resetConversation,
  deleteConversation
} from '../../conversation-service.js';
import { authenticate } from '../middleware/authenticate.js';

export const conversationsRouter = Router();

conversationsRouter.use(authenticate);

conversationsRouter.get('/', async (req, res, next) => {
  try {
    const limit = Number.parseInt(req.query.limit || '50', 10);
    const offset = Number.parseInt(req.query.offset || '0', 10);
    const search = req.query.search || '';

    const result = await listConversations({ limit, offset, search });
    res.json({
      success: true,
      data: result,
      message: 'Conversations retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

conversationsRouter.get('/:conversationId', async (req, res, next) => {
  try {
    const details = await getConversationDetails(req.params.conversationId);
    res.json({
      success: true,
      data: details,
      message: 'Conversation details retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

conversationsRouter.get('/:conversationId/messages', async (req, res, next) => {
  try {
    const messages = await getConversationMessages(req.params.conversationId);
    res.json({
      success: true,
      data: messages,
      message: 'Conversation messages retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

conversationsRouter.post('/:conversationId/reset', async (req, res, next) => {
  try {
    const result = await resetConversation(req.params.conversationId);
    res.json({
      success: true,
      data: result,
      message: 'Conversation memory reset successfully'
    });
  } catch (error) {
    next(error);
  }
});

conversationsRouter.delete('/:conversationId', async (req, res, next) => {
  try {
    const result = await deleteConversation(req.params.conversationId, {
      actor: req.user?.username || 'admin',
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: result,
      message: 'Conversation deleted successfully'
    });
  } catch (error) {
    next(error);
  }
});
