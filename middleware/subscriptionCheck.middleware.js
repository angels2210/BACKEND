/**
 * Verifica que el tenant tenga una suscripción válida (trial activo o activo).
 * Aplicar en server.js después de tenantMiddleware para todas las rutas /api.
 */
module.exports = async (req, res, next) => {
  const tenant = req.tenant;
  if (!tenant) return next();

  // Rutas públicas que siempre pasan (login, registro de cliente, datos públicos)
  const publicPaths = [
    "/api/clients/login",
    "/api/clients/register",
    "/api/clients/logout",
    "/api/tenant/public",
    "/api/login",
    "/api/logout",
    "/api/me",
    "/health"
  ];
  if (publicPaths.some(p => req.path.startsWith(p))) return next();

  if (tenant.status === "trial") {
    if (tenant.trial_ends_at && new Date() > new Date(tenant.trial_ends_at)) {
      return res.status(402).json({
        success: false,
        code: "TRIAL_EXPIRED",
        message: "Tu período de prueba de 14 días venció. Contacta a soporte para activar tu suscripción.",
        trial_ended_at: tenant.trial_ends_at
      });
    }
    // Trial vigente — agregar header informativo con días restantes
    const daysLeft = Math.ceil(
      (new Date(tenant.trial_ends_at) - new Date()) / (1000 * 60 * 60 * 24)
    );
    res.setHeader("X-Trial-Days-Left", daysLeft);
    return next();
  }

  if (tenant.status === "active") {
    return next();
  }

  // Cualquier otro estado (suspended/cancelled ya fue capturado en tenant.middleware)
  return res.status(402).json({
    success: false,
    code: "SUBSCRIPTION_INACTIVE",
    message: "Tu suscripción no está activa. Contacta soporte."
  });
};
