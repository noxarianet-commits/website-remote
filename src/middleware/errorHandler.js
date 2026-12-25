const { AppError } = require('../utils/errors');
const env = require('../config/env');

function notFoundHandler(req, res, next) {
  if (req.path.startsWith('/api')) {
    return next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
  }
  return res.status(404).sendFile('login.html', { root: require('path').join(__dirname, '../../public') });
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'Internal server error';
  const details = err.details;

  if (err.code === 'P2002') {
    statusCode = 409;
    code = 'CONFLICT';
    message = 'Duplicate resource conflict';
  } else if (err.code === 'P2025') {
    statusCode = 404;
    code = 'NOT_FOUND';
    message = 'Requested resource was not found';
  }

  if (statusCode >= 500) {
    console.error('[REMOTS SERVER ERROR]', err);
    if (env.isProduction) {
      message = 'An unexpected server error occurred';
    }
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  });
}

module.exports = { notFoundHandler, errorHandler };
