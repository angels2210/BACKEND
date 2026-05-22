const { logger } = require('./logger');

// ─── Error Handler de Express (4 parámetros) ──────────────────────────────────
const errorHandler = (err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  const message = err.message || 'Error interno del servidor';

  logger.error(`${req.method} ${req.originalUrl} → ${status}: ${message}`, {
    stack: err.stack?.split('\n').slice(0, 4).join(' | '),
    body: req.body,
    user: req.user?.id || 'anon',
    ip: req.ip
  });

  res.status(status).json({
    success: false,
    message,
    ...(process.env.NODE_ENV !== 'production' && { stack: err.stack })
  });
};

// ─── Crashes y promesas no capturadas ────────────────────────────────────────
const setupProcessHandlers = () => {
  process.on('uncaughtException', (err) => {
    logger.error('UNCAUGHT EXCEPTION — servidor se va a reiniciar', {
      message: err.message,
      stack: err.stack?.split('\n').slice(0, 5).join(' | ')
    });
    setTimeout(() => process.exit(1), 1000);
  });

  process.on('unhandledRejection', (reason, promise) => {
    logger.error('UNHANDLED REJECTION', {
      reason: String(reason),
      promise: String(promise)
    });
  });
};

module.exports = { errorHandler, setupProcessHandlers };
