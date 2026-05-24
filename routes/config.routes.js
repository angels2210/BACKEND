const router = require("express").Router();
const { Setting } = require("../models");
const auth = require("../middleware/auth.middleware");

// Helpers con scope de tenant
const getSetting = async (key, tenantId, defaultValue) => {
  const setting = await Setting.findOne({ where: { key, tenant_id: tenantId } });
  return setting ? JSON.parse(setting.value) : defaultValue;
};

const setSetting = async (key, tenantId, value) => {
  await Setting.upsert({ key, tenant_id: tenantId, value: JSON.stringify(value) });
};

// ─── Logo ─────────────────────────────────────────────────────────────────────
router.get("/settings/logo", async (req, res) => {
  try {
    const data = await getSetting("logo", req.tenant.id, { logo_url: "" });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener logo" });
  }
});

router.put("/settings/logo", auth, async (req, res) => {
  try {
    await setSetting("logo", req.tenant.id, { logo_url: req.body.logo_url });
    res.json({ logo_url: req.body.logo_url });
  } catch (err) {
    res.status(500).json({ message: "Error al guardar logo" });
  }
});

// ─── Banner ───────────────────────────────────────────────────────────────────
router.get("/settings/banner", async (req, res) => {
  try {
    const data = await getSetting("banner", req.tenant.id, { title: "Bienvenido", subtitle: "", image_url: "" });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener banner" });
  }
});

router.put("/settings/banner", auth, async (req, res) => {
  try {
    const { title, subtitle, image_url } = req.body;
    await setSetting("banner", req.tenant.id, { title, subtitle, image_url });
    res.json({ title, subtitle, image_url });
  } catch (err) {
    res.status(500).json({ message: "Error al guardar banner" });
  }
});

// ─── Contacto ─────────────────────────────────────────────────────────────────
router.get("/settings/contact", async (req, res) => {
  try {
    const data = await getSetting("contact", req.tenant.id, {
      phone: "+58 000 0000000",
      footerText: req.tenant.company_display_name || "ALLPROSUM 33, C.A."
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener contacto" });
  }
});

router.put("/settings/contact", auth, async (req, res) => {
  try {
    const { phone, footerText } = req.body;
    await setSetting("contact", req.tenant.id, { phone, footerText });
    res.json({ phone, footerText });
  } catch (err) {
    res.status(500).json({ message: "Error al guardar contacto" });
  }
});

// ─── Métodos de Pago ──────────────────────────────────────────────────────────
const defaultPaymentMethods = [
  { key: "contado", label: "De Contado", description: "Efectivo / Divisas", enabled: true, instructions: "Coordine la entrega del efectivo con su vendedor." },
  { key: "credito", label: "A Crédito", description: "Pago posterior", enabled: true, instructions: "Sujeto a aprobación del departamento de cobranzas." },
  { key: "pago_movil", label: "Pago Móvil", description: "Inmediato", enabled: true, instructions: "", bank: "", phone: "", rif: "" },
  { key: "transferencia", label: "Transferencia", description: "Bancos Nacionales", enabled: true, instructions: "", bank: "", account: "", rif: "" },
];

router.get("/settings/payment-methods", async (req, res) => {
  try {
    const data = await getSetting("payment_methods", req.tenant.id, defaultPaymentMethods);
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener métodos de pago" });
  }
});

router.put("/settings/payment-methods", auth, async (req, res) => {
  try {
    await setSetting("payment_methods", req.tenant.id, req.body.methods);
    res.json({ success: true, methods: req.body.methods });
  } catch (err) {
    res.status(500).json({ message: "Error al guardar métodos de pago" });
  }
});

// ─── Tasa BCV ─────────────────────────────────────────────────────────────────
router.get("/bcv-rate", async (req, res) => {
  try {
    const data = await getSetting("bcv-rate", req.tenant.id, { rate: 36.50, lastUpdated: new Date() });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener tasa BCV" });
  }
});

router.put("/bcv-rate", auth, async (req, res) => {
  try {
    const data = { rate: req.body.rate, lastUpdated: new Date() };
    await setSetting("bcv-rate", req.tenant.id, data);
    res.json({ message: "Tasa actualizada", ...data });
  } catch (err) {
    res.status(500).json({ message: "Error al guardar tasa BCV" });
  }
});

// ─── Alertas de stock ─────────────────────────────────────────────────────────
router.get("/settings/stock-alerts", async (req, res) => {
  try {
    const data = await getSetting("stock_alerts", req.tenant.id, { enabled: true, threshold: 10 });
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener configuración de alertas" });
  }
});

router.put("/settings/stock-alerts", auth, async (req, res) => {
  try {
    const { enabled, threshold } = req.body;
    await setSetting("stock_alerts", req.tenant.id, { enabled, threshold });
    res.json({ enabled, threshold });
  } catch (err) {
    res.status(500).json({ message: "Error al guardar configuración de alertas" });
  }
});

module.exports = router;
