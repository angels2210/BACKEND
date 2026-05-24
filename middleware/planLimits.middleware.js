const { Op } = require("sequelize");

/**
 * Uso: router.post("/", auth, checkPlanLimit("orders"), handler)
 *
 * Tipos soportados:
 *   "orders"        — límite mensual de pedidos
 *   "users"         — límite de usuarios staff
 *   "ai_chat"       — feature gateada por plan
 *   "whatsapp"      — feature gateada por plan
 *   "route_planning"— feature gateada por plan
 *   "scheduled_reports" — feature gateada por plan
 */
const checkPlanLimit = (limitType) => async (req, res, next) => {
  try {
    const plan = req.tenant?.Plan;
    if (!plan) return next(); // si no hay plan asignado, dejar pasar

    // ── Límite de pedidos por mes ─────────────────────────────────────────────
    if (limitType === "orders" && plan.max_orders_month) {
      const { Order } = require("../models");
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      const count = await Order.count({
        where: {
          tenant_id: req.tenant.id,
          createdAt: { [Op.gte]: monthStart }
        }
      });

      if (count >= plan.max_orders_month) {
        return res.status(403).json({
          success: false,
          code: "PLAN_LIMIT_ORDERS",
          message: `Alcanzaste el límite de ${plan.max_orders_month} pedidos/mes del plan ${plan.name}. Actualiza tu plan para continuar.`,
          limit: plan.max_orders_month,
          current: count
        });
      }
    }

    // ── Límite de usuarios staff ──────────────────────────────────────────────
    if (limitType === "users" && plan.max_users) {
      const { User } = require("../models");
      const staffRoles = ["admin", "administrador", "vendedor", "soporte"];
      const count = await User.count({
        where: {
          tenant_id: req.tenant.id,
          role: { [Op.in]: staffRoles }
        }
      });

      if (count >= plan.max_users) {
        return res.status(403).json({
          success: false,
          code: "PLAN_LIMIT_USERS",
          message: `Límite de ${plan.max_users} usuarios alcanzado en el plan ${plan.name}. Actualiza para agregar más.`,
          limit: plan.max_users,
          current: count
        });
      }
    }

    // ── Features gateadas ─────────────────────────────────────────────────────
    const gatedFeatures = ["ai_chat", "whatsapp", "route_planning", "scheduled_reports"];
    if (gatedFeatures.includes(limitType)) {
      const features = plan.features || {};
      if (!features[limitType]) {
        const friendlyNames = {
          ai_chat: "Chat con IA",
          whatsapp: "Integración WhatsApp",
          route_planning: "Planificación de Rutas",
          scheduled_reports: "Reportes Automáticos"
        };
        return res.status(403).json({
          success: false,
          code: "PLAN_FEATURE_GATED",
          feature: limitType,
          message: `"${friendlyNames[limitType]}" requiere el plan Pro o Empresarial. Actualiza para acceder.`
        });
      }
    }

    next();
  } catch (err) {
    next(err);
  }
};

module.exports = { checkPlanLimit };
