import { Router } from 'express';
import { getMemoryStatistics } from '../../conversation-service.js';
import { authenticate } from '../middleware/authenticate.js';

export const memoryRouter = Router();

memoryRouter.use(authenticate);

memoryRouter.get('/statistics', async (_req, res, next) => {
  try {
    const stats = await getMemoryStatistics();
    res.json({
      success: true,
      data: stats,
      message: 'Memory statistics retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});
