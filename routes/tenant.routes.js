const router = require("express").Router();
const auth = require("../middleware/auth.middleware");
const { SupportTicket } = require("../models");

// ─── Endpoint público: branding del tenant ────────────────────────────────────
// Usado por el frontend para cargar logo, colores y nombre de empresa sin autenticación
router.get("/public", async (req, res) => {
  try {
    const t = req.tenant;
    res.json({
      id:                   t.id,
      name:                 t.name,
      slug:                 t.slug,
      logo_url:             t.logo_url || null,
      primary_color:        t.primary_color || "#0F158F",
      accent_color:         t.accent_color || "#6366f1",
      company_display_name: t.company_display_name || t.name,
      status:               t.status,
      trial_ends_at:        t.trial_ends_at || null,
      plan:                 t.Plan ? { name: t.Plan.name, slug: t.Plan.slug, features: t.Plan.features } : null
    });
  } catch (err) {
    res.status(500).json({ message: "Error al obtener datos de empresa" });
  }
});

// ─── Tickets de soporte del tenant ───────────────────────────────────────────
router.get("/support-tickets", auth, async (req, res) => {
  try {
    const tickets = await SupportTicket.findAll({
      where: { tenant_id: req.tenant.id },
      order: [["createdAt", "DESC"]]
    });
    res.json(tickets);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener tickets" });
  }
});

router.post("/support-tickets", auth, async (req, res) => {
  try {
    const { subject, body, priority } = req.body;
    if (!subject || !body) {
      return res.status(400).json({ message: "subject y body son requeridos" });
    }
    const ticket = await SupportTicket.create({
      tenant_id: req.tenant.id,
      subject,
      body,
      priority: priority || "medium",
      messages: [{ role: "tenant", content: body, createdAt: new Date().toISOString() }]
    });
    res.status(201).json(ticket);
  } catch (err) {
    res.status(500).json({ message: "Error al crear ticket" });
  }
});

module.exports = router;
