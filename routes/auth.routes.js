const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User } = require("../models");
const { validate, schemas } = require("../middleware/validators");
const auth = require("../middleware/auth.middleware");

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  maxAge: 7 * 24 * 60 * 60 * 1000
};

// ─── Verificar sesión activa (cookie) ─────────────────────────────────────────
// El frontend llama esto al cargar el dashboard para confirmar que la cookie es válida
router.get("/me", auth, async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: ['id', 'username', 'name', 'email', 'role', 'seller_code', 'first_name', 'last_name']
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
        first_name: user.first_name || '',
        last_name: user.last_name || ''
      }
    });
  } catch (err) {
    res.status(401).json({ success: false, message: "Sesión inválida" });
  }
});

router.post("/login", validate(schemas.login), async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const loginField = username || email;

    if (!loginField || !password) {
      return res.status(400).json({ success: false, message: "Usuario y contraseña requeridos" });
    }

    let user = await User.findOne({ where: { username: loginField } });
    if (!user) user = await User.findOne({ where: { email: loginField } });
    if (!user) user = await User.findOne({ where: { name: loginField } });
    if (!user) return res.status(400).json({ success: false, message: "Usuario no existe" });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ success: false, message: "Contraseña incorrecta" });

    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
        username: user.username || user.name || user.email,
        first_name: user.first_name || '',
        last_name: user.last_name || '',
        seller_code: user.seller_code || ''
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
        first_name: user.first_name || '',
        last_name: user.last_name || ''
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

router.post("/clients/login", validate(schemas.clientLogin), async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ where: { email, role: "client" } });
    if (!user) return res.status(400).json({ success: false, message: "Usuario no existe" });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(400).json({ success: false, message: "Contraseña incorrecta" });

    const token = jwt.sign(
      { id: user.id, role: user.role, email: user.email },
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

router.post("/sales/clients", async (req, res) => {
  res.json({ message: "Cliente registrado exitosamente" });
});

module.exports = router;
