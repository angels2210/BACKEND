const winston = require('winston');
const morgan = require('morgan');
const path = require('path');

// ─── Winston Logger ───────────────────────────────────────────────────────────
const logDir = path.join(__dirname, '../logs');

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length
      ? ' | ' + JSON.stringify(meta)
      : '';
    return `[${timestamp}] ${level.toUpperCase().padEnd(5)} ${message}${metaStr}`;
  })
);

const logger = winston.createLogger({
  level: 'info',
  format: logFormat,
  transports: [
    // Consola → visible en pm2 logs
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        logFormat
      )
    }),
    // Solo errores
    new winston.transports.File({
      filename: path.join(logDir, 'errors.log'),
      level: 'error',
      maxsize: 5 * 1024 * 1024, // 5MB
      maxFiles: 3,
      tailable: true
    }),
    // Todo
    new winston.transports.File({
      filename: path.join(logDir, 'combined.log'),
      maxsize: 10 * 1024 * 1024, // 10MB
      maxFiles: 5,
      tailable: true
    })
  ]
});

// ─── Morgan HTTP Logger → Winston ─────────────────────────────────────────────
const morganStream = {
  write: (message) => {
    const trimmed = message.trim();
    const statusMatch = trimmed.match(/ (\d{3}) /);
    const status = statusMatch ? parseInt(statusMatch[1]) : 0;

    if (status >= 500)      logger.error(trimmed);
    else if (status >= 400) logger.warn(trimmed);
    else                    logger.info(trimmed);
  }
};

// Formato: IP método URL status tamaño tiempo
const morganFormat = ':remote-addr :method :url :status :res[content-length]B - :response-time ms';

const httpLogger = morgan(morganFormat, { stream: morganStream });

// ─── Log de petición lenta (> 2s) ────────────────────────────────────────────
const slowRequestLogger = (req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (duration > 2000) {
      logger.warn(`SLOW REQUEST: ${req.method} ${req.originalUrl} → ${duration}ms`, {
        status: res.statusCode,
        user: req.user?.id || 'anon'
      });
    }
  });
  next();
};

module.exports = { logger, httpLogger, slowRequestLogger };
