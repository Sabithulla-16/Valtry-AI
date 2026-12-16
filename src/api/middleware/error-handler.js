export function errorHandler(err, req, res, _next) {
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  const code = err.code || (status === 400 ? 'INVALID_REQUEST' : status === 401 ? 'UNAUTHORIZED' : status === 403 ? 'FORBIDDEN' : status === 404 ? 'NOT_FOUND' : 'INTERNAL_SERVER_ERROR');
  const message = status === 500 && process.env.NODE_ENV === 'production'
    ? 'An unexpected error occurred'
    : (err.message || 'Operation failed');

  if (status >= 400) {
    console.error(`[API Error ${status}] ${req.method} ${req.originalUrl}:`, err.message || err);
  }

  res.status(status).json({
    success: false,
    error: {
      code,
      message
    }
  });
}
