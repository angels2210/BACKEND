const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");
const sequelize = require("./config/database");
require("dotenv").config();

const path = require("path");
const { logger, httpLogger, slowRequestLogger } = require("./middleware/logger");
const { errorHandler, setupProcessHandlers } = require("./middleware/errorHandler");

const app = express();

// Captura crashes y promesas no manejadas
setupProcessHandlers();
app.set('trust proxy', 1); // Necesario para express-rate-limit detrás de nginx/proxy

app.use(helmet());

// ─── Archivos estáticos: comprobantes de pago ─────────────────────────────────
// Va después de helmet; se sobreescribe el header CORP para permitir carga desde el frontend
app.use('/api/uploads', (req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(path.join(__dirname, 'uploads')));
// ─────────────────────────────────────────────────────────────────────────────

const allowedOrigins = [
  "http://190.9.40.231",
  "http://190.9.40.231:3000",
  "https://allprosum33.com",
  "https://www.allprosum33.com",
  "https://admin.allprosum33.com",  // agregar esta
  "https://app.allprosum33.com",  // ← agrega esta línea
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    // Google AI Studio usa dominios dinámicos de Cloud Run
    if (origin.endsWith('.run.app')) return callback(null, true);
    callback(new Error("CORS no permitido"));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: "Demasiados intentos, espera 15 minutos" }
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  message: { success: false, message: "Demasiadas solicitudes" }
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));
app.use(cookieParser());
app.use(httpLogger);
app.use(slowRequestLogger);

app.use("/api/login", loginLimiter);
app.use("/api/clients/login", loginLimiter);
app.use("/api/clients/register", loginLimiter);
app.use("/api", apiLimiter);

app.use("/api", require("./routes/auth.routes"));
app.use("/api/products", require("./routes/product.routes"));
app.use("/api/categories", require("./routes/category.routes"));
app.use("/api/orders", require("./routes/order.routes"));
app.use("/api/clients", require("./routes/client.routes"));
app.use("/api/messages", require("./routes/message.routes"));
app.use("/api/admin", require("./routes/admin.routes"));
app.use('/api/commissions', require('./routes/commission_routes'));
app.use("/api/chat", require("./routes/chat"));
app.use("/api", require("./routes/bcv_routes"));
app.use("/api", require("./routes/config.routes"));

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use(errorHandler);

sequelize.authenticate()
  .then(() => {
    logger.info("Base de datos conectada");
    app.listen(process.env.PORT || 5000, '0.0.0.0', () => {
      logger.info(`Servidor corriendo en puerto ${process.env.PORT || 5000}`);
    });
  })
  .catch(err => {
    logger.error("Error conectando DB:", { message: err.message });
    process.exit(1);
  });
