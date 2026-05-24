const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Tenant, Plan, User, Setting } = require("../models");

function slugify(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

// POST /api/onboarding/register — registro público de nueva distribuidora
router.post("/register", async (req, res) => {
  try {
    const { company_name, rif, email, phone, password, slug_preference } = req.body;

    if (!company_name || !email || !password) {
      return res.status(400).json({ success: false, message: "company_name, email y password son requeridos" });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: "La contraseña debe tener al menos 6 caracteres" });
    }

    // Generar slug único
    let slug = slug_preference ? slugify(slug_preference) : slugify(company_name);
    const existing = await Tenant.findOne({ where: { slug } });
    if (existing) {
      slug = slug + "-" + Math.floor(Math.random() * 900 + 100);
    }

    // Trial de 14 días con plan Básico
    const basicPlan = await Plan.findOne({ where: { slug: "basico" } });
    const trialEnd = new Date();
    trialEnd.setDate(trialEnd.getDate() + 14);

    const tenant = await Tenant.create({
      name:                 company_name,
      slug,
      rif:                  rif || null,
      email,
      phone:                phone || null,
      status:               "trial",
      plan_id:              basicPlan?.id || null,
      trial_ends_at:        trialEnd,
      company_display_name: company_name,
      primary_color:        "#0F158F",
      accent_color:         "#6366f1"
    });

    // Crear usuario admin del tenant
    const hashedPassword = await bcrypt.hash(password, 10);
    const adminUser = await User.create({
      name:      company_name,
      username:  email,
      email,
      password:  hashedPassword,
      role:      "admin",
      tenant_id: tenant.id
    });

    // Settings iniciales del tenant
    const defaultSettings = [
      { key: "logo",             value: JSON.stringify({ logo_url: "" }) },
      { key: "banner",           value: JSON.stringify({ title: `Bienvenido a ${company_name}`, subtitle: "", image_url: "" }) },
      { key: "contact",          value: JSON.stringify({ phone: phone || "", footerText: company_name }) },
      { key: "payment_methods",  value: JSON.stringify([
        { key: "contado", label: "De Contado", enabled: true, instructions: "" },
        { key: "credito", label: "A Crédito", enabled: true, instructions: "" }
      ])},
      { key: "bcv-rate",         value: JSON.stringify({ rate: 36.50, lastUpdated: new Date() }) },
      { key: "stock_alerts",     value: JSON.stringify({ enabled: true, threshold: 10 }) }
    ];

    for (const s of defaultSettings) {
      await Setting.create({ ...s, tenant_id: tenant.id });
    }

    // JWT de login inmediato (funciones Pro durante el trial)
    const token = jwt.sign(
      {
        id:        adminUser.id,
        role:      adminUser.role,
        tenant_id: tenant.id,
        username:  email
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.status(201).json({
      success: true,
      message: `Bienvenido a ${company_name}. Tu trial de 14 días ha comenzado.`,
      tenant: { id: tenant.id, slug, name: company_name, trial_ends_at: trialEnd },
      token,
      dashboard_url: `https://${slug}.allprosum33.com`
    });

  } catch (err) {
    console.error("[onboarding/register]", err);
    res.status(500).json({ success: false, message: "Error al registrar empresa", detail: err.message });
  }
});

// GET /api/onboarding/check-slug?slug=losandes — verifica disponibilidad
router.get("/check-slug", async (req, res) => {
  try {
    const slug = slugify(req.query.slug || "");
    if (!slug) return res.json({ available: false, message: "Slug inválido" });
    const existing = await Tenant.findOne({ where: { slug } });
    res.json({ available: !existing, slug });
  } catch (err) {
    res.status(500).json({ available: false });
  }
});

module.exports = router;
