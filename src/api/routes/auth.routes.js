import { Router } from 'express';
import {
  isSetupComplete,
  setupAdmin,
  registerUser,
  login,
  refreshSession,
  logout,
  changePassword,
  getCurrentUser
} from '../../services/auth-service.js';
import { authenticate } from '../middleware/authenticate.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { requireFields } from '../middleware/validate-request.js';

export const authRouter = Router();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Too many login attempts. Please try again later.' });

authRouter.post('/setup-status', (_req, res) => {
  res.json({
    success: true,
    data: {
      isSetupComplete: isSetupComplete()
    },
    message: 'Setup status checked successfully'
  });
});

authRouter.post('/setup', requireFields(['username', 'password']), async (req, res, next) => {
  try {
    const result = await setupAdmin({
      username: req.body.username,
      password: req.body.password,
      setupSecret: req.body.setupSecret,
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    res.status(201).json({
      success: true,
      data: result,
      message: 'Account created successfully'
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/register', loginLimiter, requireFields(['username', 'password']), async (req, res, next) => {
  try {
    const result = await registerUser({
      username: req.body.username,
      password: req.body.password,
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    res.status(201).json({
      success: true,
      data: result,
      message: 'Account created successfully'
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/login', loginLimiter, requireFields(['username', 'password']), (req, res, next) => {
  try {
    const result = login({
      username: req.body.username,
      password: req.body.password,
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    res.json({
      success: true,
      data: result,
      message: 'Logged in successfully'
    });
  } catch (error) {
    res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_CREDENTIALS',
        message: error.message
      }
    });
  }
});

authRouter.post('/refresh', requireFields(['refreshToken']), (req, res, next) => {
  try {
    const result = refreshSession({
      refreshToken: req.body.refreshToken,
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    res.json({
      success: true,
      data: result,
      message: 'Session refreshed successfully'
    });
  } catch (error) {
    res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_REFRESH_TOKEN',
        message: error.message
      }
    });
  }
});

authRouter.post('/logout', authenticate, (req, res) => {
  const header = req.get('authorization') || '';
  const token = header.slice(7).trim();
  logout({ accessToken: token, ipAddress: req.ip });
  res.json({
    success: true,
    data: null,
    message: 'Logged out successfully'
  });
});

authRouter.get('/me', authenticate, (req, res, next) => {
  try {
    const user = getCurrentUser(req.user.id);
    res.json({
      success: true,
      data: user,
      message: 'Current user retrieved successfully'
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/change-password', authenticate, requireFields(['currentPassword', 'newPassword']), (req, res, next) => {
  try {
    const result = changePassword({
      userId: req.user.id,
      currentPassword: req.body.currentPassword,
      newPassword: req.body.newPassword,
      ipAddress: req.ip
    });
    res.json({
      success: true,
      data: result,
      message: 'Password changed successfully'
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_PASSWORD_CHANGE',
        message: error.message
      }
    });
  }
});
