const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const { User } = require("../models");
const { validate, schemas } = require("../middleware/validators");
const auth = require("../middleware/auth.middleware");

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  maxAge: 7 * 24 * 60 * 60 * 1000
};

// ─── Verificar sesión activa ──────────────────────────────────────────────────
router.get("/me", auth, async (req, res) => {
  try {
    const user = await User.findOne({
      where: { id: req.user.id, tenant_id: req.tenant.id },
      attributes: ["id", "username", "name", "email", "role", "seller_code", "first_name", "last_name"]
    });
    if (!user) return res.status(401).json({ success: false, message: "Usuario no encontrado" });

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username || user.name || user.email,
        name: user.name,
        email: user.email,
        role: user.role,
        seller_code: user.seller_code,
        first_name: user.first_name || "",
        last_name: user.last_name || ""
      }
    });
  } catch (err) {
    res.status(401).json({ success: false, message: "Sesión inválida" });
  }
});

// ─── Login Admin/Staff ────────────────────────────────────────────────────────
router.post("/login", validate(schemas.login), async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const loginField = username || email;

    if (!loginField || !password) {
      return res.status(400).json({ success: false, message: "Usuario y contraseña requeridos" });
    }

    // Buscar usuario dentro del tenant actual
    let user = await User.findOne({
      where: { username: loginField, tenant_id: req.tenant.id }
    });
    if (!user) {
      user = await User.findOne({
        where: { email: loginField, tenant_id: req.tenant.id }
      });
    }
    if (!user) {
      user = await User.findOne({
        where: { name: loginField, tenant_id: req.tenant.id }
      });
    }
    if (!user) return res.status(400).json({ success: false, message: "Usuario no existe" });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ success: false, message: "Contraseña incorrecta" });

    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
        tenant_id: req.tenant.id,
        username: user.username || user.name || user.email,
        first_name: user.first_name || "",
        last_name: user.last_name || "",
        seller_code: user.seller_code || ""
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.cookie("adminToken", token, COOKIE_OPTIONS);

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username || user.name || user.email,
        name: user.name,
        email: user.email,
        role: user.role,
        seller_code: user.seller_code,
        first_name: user.first_name || "",
        last_name: user.last_name || ""
      }
    });
  } catch (err) {
    console.error("Error en login:", err);
    res.status(500).json({ success: false, message: "Error interno del servidor" });
  }
});

router.post("/logout", (req, res) => {
  res.clearCookie("adminToken", COOKIE_OPTIONS);
  res.json({ success: true, message: "Sesión cerrada" });
});

// ─── Login Cliente ────────────────────────────────────────────────────────────
router.post("/clients/login", validate(schemas.clientLogin), async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({
      where: { email, role: "client", tenant_id: req.tenant.id }
    });
    if (!user) return res.status(400).json({ success: false, message: "Usuario no existe" });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ success: false, message: "Contraseña incorrecta" });

    const token = jwt.sign(
      { id: user.id, role: user.role, email: user.email, tenant_id: req.tenant.id },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.cookie("clientToken", token, COOKIE_OPTIONS);

    res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || null,
        address: user.address || null,
        type: user.type || "natural",
        identification: user.identification || null,
        role: "client"
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Error interno" });
  }
});

router.post("/clients/logout", (req, res) => {
  res.clearCookie("clientToken", COOKIE_OPTIONS);
  res.json({ success: true, message: "Sesión cerrada" });
});

module.exports = router;
