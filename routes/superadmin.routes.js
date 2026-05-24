const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const sequelize = require("../config/database");
const {
  SuperAdmin, Tenant, Plan, Subscription, User, Order,
  Announcement, SupportTicket
} = require("../models");
const superAdminAuth = require("../middleware/superAdminAuth.middleware");

const COOKIE_OPTIONS = {
  httpOnly: true, secure: true, sameSite: "none",
  maxAge: 12 * 60 * 60 * 1000 // 12 horas
};

// ─── Auth del Super Admin ─────────────────────────────────────────────────────
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ success: false, message: "Email y password requeridos" });

    const admin = await SuperAdmin.findOne({ where: { email } });
    if (!admin) return res.status(401).json({ success: false, message: "Credenciales inválidas" });

    const valid = await bcrypt.compare(password, admin.password);
    if (!valid) return res.status(401).json({ success: false, message: "Credenciales inválidas" });

    const secret = process.env.JWT_SUPERADMIN_SECRET || process.env.JWT_SECRET;
    const token = jwt.sign(
      { id: admin.id, email: admin.email, name: admin.name, superadmin: true },
      secret,
      { expiresIn: "12h" }
    );

    res.cookie("superAdminToken", token, COOKIE_OPTIONS);
    res.json({ success: true, admin: { id: admin.id, email: admin.email, name: admin.name } });
  } catch (err) {
    res.status(500).json({ success: false, message: "Error interno" });
  }
});

router.get("/me", superAdminAuth, async (req, res) => {
  try {
    const admin = await SuperAdmin.findByPk(req.superAdmin.id, {
      attributes: ["id", "email", "name"]
    });
    if (!admin) return res.status(404).json({ success: false });
    res.json({ success: true, admin });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

router.post("/logout", superAdminAuth, (req, res) => {
  res.clearCookie("superAdminToken", COOKIE_OPTIONS);
  res.json({ success: true, message: "Sesión cerrada" });
});

// ─── Tenants ──────────────────────────────────────────────────────────────────
router.get("/tenants", superAdminAuth, async (req, res) => {
  try {
    const tenants = await Tenant.findAll({
      include: [{ model: Plan, as: "Plan" }],
      order: [["createdAt", "DESC"]]
    });

    const result = await Promise.all(tenants.map(async (t) => {
      const userCount = await User.count({ where: { tenant_id: t.id, role: { [Op.ne]: "client" } } });
      const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
      const orderCount = await Order.count({ where: { tenant_id: t.id, createdAt: { [Op.gte]: monthStart } } });
      return {
        id: t.id, name: t.name, slug: t.slug, rif: t.rif, email: t.email,
        phone: t.phone, city: t.city, status: t.status,
        plan: t.Plan ? { id: t.Plan.id, name: t.Plan.name, slug: t.Plan.slug, price_usd: t.Plan.price_usd } : null,
        trial_ends_at: t.trial_ends_at,
        logo_url: t.logo_url, primary_color: t.primary_color,
        company_display_name: t.company_display_name,
        notes: t.notes,
        users_count: userCount,
        orders_this_month: orderCount,
        createdAt: t.createdAt
      };
    }));

    res.json(result);
  } catch (err) {
    console.error("[superadmin/tenants GET]", err);
    res.status(500).json({ message: "Error al obtener tenants" });
  }
});

router.get("/tenants/:id", superAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findByPk(req.params.id, {
      include: [
        { model: Plan, as: "Plan" },
        { model: Subscription, include: [Plan] },
        { model: SupportTicket }
      ]
    });
    if (!tenant) return res.status(404).json({ message: "Tenant no encontrado" });

    const userCount  = await User.count({ where: { tenant_id: tenant.id, role: { [Op.ne]: "client" } } });
    const clientCount = await User.count({ where: { tenant_id: tenant.id, role: "client" } });
    const orderCount = await Order.count({ where: { tenant_id: tenant.id } });

    res.json({ ...tenant.toJSON(), stats: { users: userCount, clients: clientCount, orders_total: orderCount } });
  } catch (err) {
    res.status(500).json({ message: "Error al obtener tenant" });
  }
});

router.post("/tenants", superAdminAuth, async (req, res) => {
  try {
    const { name, slug, rif, email, phone, city, plan_id, notes, primary_color, accent_color } = req.body;
    if (!name || !email) return res.status(400).json({ message: "name y email requeridos" });

    const tenant = await Tenant.create({
      name, slug: slug || name.toLowerCase().replace(/\s+/g, "-").slice(0, 30),
      rif, email, phone, city,
      plan_id: plan_id || null,
      status: "active",
      primary_color: primary_color || "#0F158F",
      accent_color: accent_color || "#6366f1",
      company_display_name: name,
      notes
    });

    res.status(201).json(tenant);
  } catch (err) {
    if (err.name === "SequelizeUniqueConstraintError") return res.status(400).json({ message: "El slug ya existe" });
    res.status(500).json({ message: "Error al crear tenant" });
  }
});

router.put("/tenants/:id", superAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findByPk(req.params.id);
    if (!tenant) return res.status(404).json({ message: "Tenant no encontrado" });

    const allowedFields = ["name", "slug", "rif", "email", "phone", "city", "address",
      "status", "plan_id", "trial_ends_at", "logo_url", "primary_color", "accent_color",
      "company_display_name", "notes"];
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) tenant[field] = req.body[field];
    }
    await tenant.save();
    res.json(tenant);
  } catch (err) {
    res.status(500).json({ message: "Error al actualizar tenant" });
  }
});

router.post("/tenants/:id/suspend", superAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findByPk(req.params.id);
    if (!tenant) return res.status(404).json({ message: "Tenant no encontrado" });
    tenant.status = "suspended";
    await tenant.save();
    res.json({ success: true, message: `${tenant.name} suspendido` });
  } catch (err) {
    res.status(500).json({ message: "Error al suspender tenant" });
  }
});

router.post("/tenants/:id/activate", superAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findByPk(req.params.id);
    if (!tenant) return res.status(404).json({ message: "Tenant no encontrado" });
    tenant.status = "active";
    await tenant.save();
    res.json({ success: true, message: `${tenant.name} activado` });
  } catch (err) {
    res.status(500).json({ message: "Error al activar tenant" });
  }
});

router.delete("/tenants/:id", superAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findByPk(req.params.id);
    if (!tenant) return res.status(404).json({ message: "Tenant no encontrado" });

    // Soft delete: cancelar en lugar de destruir (preserva datos para auditoría)
    tenant.status = "cancelled";
    await tenant.save();
    res.json({ success: true, message: `${tenant.name} cancelado` });
  } catch (err) {
    res.status(500).json({ message: "Error al eliminar tenant" });
  }
});

// ─── Impersonación ────────────────────────────────────────────────────────────
router.post("/impersonate/:tenantId", superAdminAuth, async (req, res) => {
  try {
    const tenant = await Tenant.findByPk(req.params.tenantId);
    if (!tenant) return res.status(404).json({ message: "Tenant no encontrado" });

    const adminUser = await User.findOne({
      where: { tenant_id: tenant.id, role: { [Op.in]: ["admin", "administrador"] } }
    });
    if (!adminUser) return res.status(404).json({ message: "No hay usuario admin en este tenant" });

    const impersonateToken = jwt.sign(
      {
        id: adminUser.id,
        role: adminUser.role,
        tenant_id: tenant.id,
        username: adminUser.username || adminUser.email,
        impersonated_by: req.superAdmin.id,
        impersonating: true
      },
      process.env.JWT_SECRET,
      { expiresIn: "1h" }
    );

    res.json({
      success: true,
      token: impersonateToken,
      tenant_slug: tenant.slug,
      dashboard_url: `https://${tenant.slug}.allprosum33.com`,
      expires_in: "1 hora"
    });
  } catch (err) {
    res.status(500).json({ message: "Error al impersonar tenant" });
  }
});

// ─── Suscripciones ────────────────────────────────────────────────────────────
router.get("/subscriptions", superAdminAuth, async (req, res) => {
  try {
    const subs = await Subscription.findAll({
      include: [
        { model: Tenant },
        { model: Plan }
      ],
      order: [["createdAt", "DESC"]]
    });
    res.json(subs);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener suscripciones" });
  }
});

router.post("/subscriptions", superAdminAuth, async (req, res) => {
  try {
    const { tenant_id, plan_id, amount_usd, payment_method, payment_reference, paid_at, notes } = req.body;
    if (!tenant_id || !plan_id) return res.status(400).json({ message: "tenant_id y plan_id requeridos" });

    const periodStart = paid_at ? new Date(paid_at) : new Date();
    const periodEnd   = new Date(periodStart);
    periodEnd.setMonth(periodEnd.getMonth() + 1);

    const sub = await Subscription.create({
      tenant_id, plan_id, status: "active",
      current_period_start: periodStart,
      current_period_end:   periodEnd,
      amount_usd, payment_method, payment_reference,
      paid_at: paid_at || new Date(), notes
    });

    // Activar el tenant
    await Tenant.update({ status: "active", plan_id }, { where: { id: tenant_id } });

    res.status(201).json(sub);
  } catch (err) {
    res.status(500).json({ message: "Error al registrar suscripción" });
  }
});

router.put("/subscriptions/:id", superAdminAuth, async (req, res) => {
  try {
    const sub = await Subscription.findByPk(req.params.id);
    if (!sub) return res.status(404).json({ message: "Suscripción no encontrada" });

    const fields = ["status", "current_period_start", "current_period_end",
      "amount_usd", "payment_method", "payment_reference", "paid_at", "notes"];
    for (const f of fields) {
      if (req.body[f] !== undefined) sub[f] = req.body[f];
    }
    await sub.save();
    res.json(sub);
  } catch (err) {
    res.status(500).json({ message: "Error al actualizar suscripción" });
  }
});

// ─── Analytics / Revenue ──────────────────────────────────────────────────────
router.get("/analytics", superAdminAuth, async (req, res) => {
  try {
    const [total, active, trial, suspended] = await Promise.all([
      Tenant.count(),
      Tenant.count({ where: { status: "active" } }),
      Tenant.count({ where: { status: "trial" } }),
      Tenant.count({ where: { status: "suspended" } })
    ]);

    // MRR: suma de suscripciones activas del mes actual
    const activeSubs = await Subscription.findAll({
      where: { status: "active" },
      include: [Plan]
    });
    const mrr = activeSubs.reduce((sum, s) => sum + (s.Plan?.price_usd || s.amount_usd || 0), 0);

    // Tenants creados este mes
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const newThisMonth = await Tenant.count({ where: { createdAt: { [Op.gte]: monthStart } } });

    // Churn del último mes (cancelados)
    const churn = await Tenant.count({
      where: {
        status: "cancelled",
        updatedAt: { [Op.gte]: monthStart }
      }
    });

    res.json({
      total_tenants: total,
      active_tenants: active,
      trial_tenants: trial,
      suspended_tenants: suspended,
      mrr_usd: parseFloat(mrr.toFixed(2)),
      arr_usd: parseFloat((mrr * 12).toFixed(2)),
      new_this_month: newThisMonth,
      churn_this_month: churn
    });
  } catch (err) {
    res.status(500).json({ message: "Error al obtener analytics" });
  }
});

router.get("/analytics/tenant/:id", superAdminAuth, async (req, res) => {
  try {
    const tenantId = parseInt(req.params.id);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);

    const [users, clients, ordersMonth, ordersTotal, subs] = await Promise.all([
      User.count({ where: { tenant_id: tenantId, role: { [Op.ne]: "client" } } }),
      User.count({ where: { tenant_id: tenantId, role: "client" } }),
      Order.count({ where: { tenant_id: tenantId, createdAt: { [Op.gte]: monthStart } } }),
      Order.count({ where: { tenant_id: tenantId } }),
      Subscription.findAll({ where: { tenant_id: tenantId }, order: [["createdAt", "DESC"]], limit: 6 })
    ]);

    res.json({
      tenant_id: tenantId,
      staff_users: users,
      client_users: clients,
      orders_this_month: ordersMonth,
      orders_total: ordersTotal,
      recent_subscriptions: subs
    });
  } catch (err) {
    res.status(500).json({ message: "Error al obtener analytics del tenant" });
  }
});

// ─── Anuncios ─────────────────────────────────────────────────────────────────
router.get("/announcements", superAdminAuth, async (req, res) => {
  try {
    const announcements = await Announcement.findAll({ order: [["createdAt", "DESC"]] });
    res.json(announcements);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener anuncios" });
  }
});

router.post("/announcements", superAdminAuth, async (req, res) => {
  try {
    const { title, body, target, tenant_id, expires_at } = req.body;
    if (!title || !body) return res.status(400).json({ message: "title y body requeridos" });
    const ann = await Announcement.create({ title, body, target: target || "all", tenant_id: tenant_id || null, expires_at: expires_at || null });
    res.status(201).json(ann);
  } catch (err) {
    res.status(500).json({ message: "Error al crear anuncio" });
  }
});

router.delete("/announcements/:id", superAdminAuth, async (req, res) => {
  try {
    const ann = await Announcement.findByPk(req.params.id);
    if (!ann) return res.status(404).json({ message: "Anuncio no encontrado" });
    await ann.destroy();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: "Error al eliminar anuncio" });
  }
});

// ─── Tickets de Soporte ───────────────────────────────────────────────────────
router.get("/support-tickets", superAdminAuth, async (req, res) => {
  try {
    const tickets = await SupportTicket.findAll({
      include: [{ model: Tenant, attributes: ["id", "name", "slug", "email"] }],
      order: [["createdAt", "DESC"]]
    });
    res.json(tickets);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener tickets" });
  }
});

router.put("/support-tickets/:id", superAdminAuth, async (req, res) => {
  try {
    const ticket = await SupportTicket.findByPk(req.params.id);
    if (!ticket) return res.status(404).json({ message: "Ticket no encontrado" });

    if (req.body.status) ticket.status = req.body.status;
    if (req.body.priority) ticket.priority = req.body.priority;

    if (req.body.reply) {
      const msgs = ticket.messages || [];
      msgs.push({ role: "superadmin", content: req.body.reply, createdAt: new Date().toISOString() });
      ticket.messages = msgs;
    }
    await ticket.save();
    res.json(ticket);
  } catch (err) {
    res.status(500).json({ message: "Error al actualizar ticket" });
  }
});

// ─── Planes ───────────────────────────────────────────────────────────────────
router.get("/plans", superAdminAuth, async (req, res) => {
  try {
    const plans = await Plan.findAll({ order: [["price_usd", "ASC"]] });
    res.json(plans);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener planes" });
  }
});

router.put("/plans/:id", superAdminAuth, async (req, res) => {
  try {
    const plan = await Plan.findByPk(req.params.id);
    if (!plan) return res.status(404).json({ message: "Plan no encontrado" });

    const fields = ["name", "price_usd", "max_users", "max_orders_month", "features", "is_active"];
    for (const f of fields) {
      if (req.body[f] !== undefined) plan[f] = req.body[f];
    }
    await plan.save();
    res.json(plan);
  } catch (err) {
    res.status(500).json({ message: "Error al actualizar plan" });
  }
});

module.exports = router;
