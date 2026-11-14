import { validateAccessToken } from '../../services/auth-service.js';

export function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  if (!header.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Bearer token authorization is required.'
      }
    });
  }

  const token = header.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Invalid authorization token.'
      }
    });
  }

  const auth = validateAccessToken(token);
  if (!auth) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Session has expired or token is invalid.'
      }
    });
  }

  req.user = auth.user;
  req.session = auth.session;
  next();
}
