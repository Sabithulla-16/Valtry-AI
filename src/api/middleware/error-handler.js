import { createLogger } from '../../logger.js';

const log = createLogger('api');

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route not found: ${req.method} ${req.originalUrl}`
    }
  });
}

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    return;
  }

  let status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
    ? err.status
    : (Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600 ? err.statusCode : 500);

  let code = err?.code;
  let message = err?.message || 'Operation failed';

  // Handle Express JSON parser errors cleanly as 400
  if (err instanceof SyntaxError && err.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON request body';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request payload exceeds size limit';
  }

  if (!code) {
    code = status === 400
      ? 'INVALID_REQUEST'
      : status === 401
        ? 'UNAUTHORIZED'
        : status === 403
          ? 'FORBIDDEN'
          : status === 404
            ? 'NOT_FOUND'
            : status === 429
              ? 'RATE_LIMITED'
              : 'INTERNAL_SERVER_ERROR';
  }

  const publicMessage = status >= 500 && process.env.NODE_ENV === 'production'
    ? 'An unexpected error occurred'
    : message;

  if (status >= 500) {
    log.error(`${req.method} ${req.originalUrl} -> ${status}`, {
      code,
      error: message,
      ...(process.env.NODE_ENV !== 'production' && err?.stack ? { stack: err.stack } : {})
    });
  } else if (status >= 400 && status !== 404) {
    log.warn(`${req.method} ${req.originalUrl} -> ${status}`, { code, error: message });
  }

  res.status(status).json({
    success: false,
    error: {
      code,
      message: publicMessage
    }
  });
}
