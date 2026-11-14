import { Router } from 'express';
import {
  getDashboardSummary,
  getDashboardActivity,
  getDashboardUsage
} from '../../services/dashboard-service.js';
import { authenticate } from '../middleware/authenticate.js';

export const dashboardRouter = Router();

dashboardRouter.use(authenticate);

dashboardRouter.get('/summary', async (_req, res, next) => {
  try {
    const summary = await getDashboardSummary();
    res.json({
      success: true,
      data: summary,
      message: 'Dashboard summary retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

dashboardRouter.get('/activity', (req, res, next) => {
  try {
    const limit = Number.parseInt(req.query.limit || '20', 10);
    const activity = getDashboardActivity({ limit });
    res.json({
      success: true,
      data: activity,
      message: 'Recent activity retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

dashboardRouter.get('/usage', (_req, res, next) => {
  try {
    const usage = getDashboardUsage();
    res.json({
      success: true,
      data: usage,
      message: 'Usage metrics retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});
