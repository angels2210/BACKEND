const { Tenant, Plan } = require("../models");

/**
 * Resuelve el tenant actual a partir del subdominio (Host header)
 * o del header X-Tenant-ID (para apps móviles Capacitor).
 *
 * Inyecta req.tenant con el objeto Tenant + su Plan incluido.
 * Rutas excluidas: /api/superadmin/* y /api/onboarding/*
 */
module.exports = async (req, res, next) => {
  try {
    let tenant = null;

    // Prioridad 1: header explícito (app móvil / Capacitor)
    const tenantIdHeader = req.headers["x-tenant-id"];
    if (tenantIdHeader) {
      const id = parseInt(tenantIdHeader, 10);
      if (!isNaN(id)) {
        tenant = await Tenant.findByPk(id, { include: [{ model: Plan, as: "Plan" }] });
      }
    }

    // Prioridad 2: subdominio del Host header
    if (!tenant) {
      const host = (req.headers.host || "").split(":")[0]; // quitar puerto si viene
      const parts = host.split(".");
      // slug.allprosum33.com → parts = ["slug","allprosum33","com"]
      if (parts.length >= 3) {
        const slug = parts[0];
        // Ignorar subdominios del sistema
        if (!["www", "superadmin", "api"].includes(slug)) {
          tenant = await Tenant.findOne({
            where: { slug },
            include: [{ model: Plan, as: "Plan" }]
          });
        }
      }
    }

    if (!tenant) {
      return res.status(404).json({
        success: false,
        message: "Empresa no encontrada. Verifica la URL."
      });
    }

    if (tenant.status === "suspended") {
      return res.status(403).json({
        success: false,
        code: "TENANT_SUSPENDED",
        message: "Esta cuenta ha sido suspendida. Contacta al soporte: wa.me/584140000000"
      });
    }

    if (tenant.status === "cancelled") {
      return res.status(403).json({
        success: false,
        code: "TENANT_CANCELLED",
        message: "Esta cuenta ha sido cancelada."
      });
    }

    req.tenant = tenant;
    next();
  } catch (err) {
    next(err);
  }
};
