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

// ─── Middlewares SaaS ──────────────────────────────────────────────────────────
const tenantMiddleware      = require("./middleware/tenant.middleware");
const subscriptionCheck     = require("./middleware/subscriptionCheck.middleware");
const superAdminAuth        = require("./middleware/superAdminAuth.middleware");

const app = express();

setupProcessHandlers();
app.set("trust proxy", 1);
app.use(helmet());

// ─── Archivos estáticos: comprobantes de pago ─────────────────────────────────
app.use("/api/uploads", (req, res, next) => {
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  next();
}, express.static(path.join(__dirname, "uploads")));

// ─── CORS dinámico: acepta cualquier subdominio de allprosum33.com ────────────
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (
      origin === "https://allprosum33.com" ||
      origin === "https://www.allprosum33.com" ||
      origin.endsWith(".allprosum33.com") ||
      origin.startsWith("http://localhost:") ||
      origin.startsWith("http://190.9.40.231") ||
      origin.endsWith(".run.app")
    ) {
      return callback(null, true);
    }
    callback(new Error("CORS no permitido para: " + origin));
  },
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Tenant-ID"],
  credentials: true
}));

// ─── Rate limiting ─────────────────────────────────────────────────────────────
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

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));
app.use(cookieParser());
app.use(httpLogger);
app.use(slowRequestLogger);

// ─── Rate limiters ─────────────────────────────────────────────────────────────
app.use("/api/login",           loginLimiter);
app.use("/api/clients/login",   loginLimiter);
app.use("/api/clients/register", loginLimiter);
app.use("/api/superadmin/login", loginLimiter);
app.use("/api",                 apiLimiter);

// ─── Health check (sin middlewares de tenant) ─────────────────────────────────
app.get("/health", (req, res) => res.json({ status: "ok", timestamp: new Date().toISOString() }));

// ─── Rutas Super Admin (sin tenant middleware) ────────────────────────────────
app.use("/api/superadmin", require("./routes/superadmin.routes"));

// ─── Ruta de onboarding pública (sin tenant middleware) ───────────────────────
app.use("/api/onboarding", require("./routes/onboarding.routes"));

// ─── TODAS las demás rutas pasan por tenant middleware ────────────────────────
app.use("/api", tenantMiddleware);
app.use("/api", subscriptionCheck);

// ─── Rutas tenant-scoped ──────────────────────────────────────────────────────
app.use("/api",              require("./routes/auth.routes"));
app.use("/api/products",     require("./routes/product.routes"));
app.use("/api/categories",   require("./routes/category.routes"));
app.use("/api/orders",       require("./routes/order.routes"));
app.use("/api/clients",      require("./routes/client.routes"));
app.use("/api/messages",     require("./routes/message.routes"));
app.use("/api/admin",        require("./routes/admin.routes"));
app.use("/api/commissions",  require("./routes/commission_routes"));
app.use("/api/chat",         require("./routes/chat"));
app.use("/api",              require("./routes/bcv_routes"));
app.use("/api",              require("./routes/config.routes"));
app.use("/api/tenant",       require("./routes/tenant.routes"));
app.use("/api/alerts",       require("./routes/alerts.routes"));
app.use("/api/reports",      require("./routes/reports.routes"));

app.use(errorHandler);

sequelize.authenticate()
  .then(() => {
    logger.info("Base de datos conectada");
    app.listen(process.env.PORT || 5000, "0.0.0.0", () => {
      logger.info(`Servidor corriendo en puerto ${process.env.PORT || 5000}`);
    });
  })
  .catch(err => {
    logger.error("Error conectando DB:", { message: err.message });
    process.exit(1);
  });
