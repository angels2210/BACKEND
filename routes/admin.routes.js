const router = require("express").Router();
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");
const auth = require("../middleware/auth.middleware");
const { User, Order, OrderItem, Product, Setting, AuditLog } = require("../models");
const { Op } = require("sequelize");

// Helper para capturar IP real
const getClientIp = (req) => {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || req.ip || 'desconocida';
};

// GET todos los usuarios
router.get("/users", auth, async (req, res) => {
  try {
    const users = await User.findAll({
      where: { role: { [Op.ne]: "client" } },
      attributes: ["id", "username", "name", "email", "role", "seller_code", "first_name", "last_name"]
    });
    res.json(users.map(u => ({
      id: u.id,
      username: u.username || u.name || u.email,
      first_name: u.first_name || '',
      last_name: u.last_name || '',
      role: u.role,
      seller_code: u.seller_code
    })));
  } catch (err) {
    console.error("Error obteniendo usuarios:", err);
    res.status(500).json({ message: "Error al obtener usuarios" });
  }
});

// POST crear usuario
router.post("/users", auth, async (req, res) => {
  try {
    const { username, password, role, seller_code, first_name, last_name } = req.body;
    if (!username || !password) return res.status(400).json({ message: "Username y password requeridos" });
    if (!first_name || !last_name) return res.status(400).json({ message: "Nombre y apellido son obligatorios" });
    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({
      username,
      name: username,
      email: `${username}@allprosum.local`,
      password: hashed,
      role: role || "vendedor",
      seller_code: seller_code || null,
      first_name: first_name.trim(),
      last_name: last_name.trim()
    });

    await AuditLog.create({
      user_id: req.user.id,
      username: req.user.username || (req.user.first_name ? req.user.first_name + ' ' + (req.user.last_name || '') : 'Sistema').trim(),
      action: "CREATE_USER",
      details: `Usuario creado: ${user.username} (${user.role}) - Nombre: ${user.first_name} ${user.last_name}`,
      ip_address: getClientIp(req)
    });

    res.json({ id: user.id, username: user.username, role: user.role, seller_code: user.seller_code, first_name: user.first_name, last_name: user.last_name });
  } catch (err) {
    console.error("Error creando usuario:", err);
    if (err.name === "SequelizeUniqueConstraintError") return res.status(400).json({ message: "El usuario ya existe" });
    res.status(500).json({ message: "Error al crear usuario" });
  }
});

// PUT actualizar usuario
router.put("/users/:id", auth, async (req, res) => {
  try {
    const { username, role, password, seller_code, first_name, last_name } = req.body;
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ message: "Usuario no encontrado" });
    if (!first_name || !last_name) return res.status(400).json({ message: "Nombre y apellido son obligatorios" });
    user.username = username || user.username;
    user.name = username || user.name;
    user.role = role || user.role;
    user.seller_code = seller_code !== undefined ? seller_code : user.seller_code;
    user.first_name = first_name.trim();
    user.last_name = last_name.trim();
    if (password && password.trim() !== "") user.password = await bcrypt.hash(password, 10);
    await user.save();

    await AuditLog.create({
      user_id: req.user.id,
      username: req.user.username || (req.user.first_name ? req.user.first_name + ' ' + (req.user.last_name || '') : 'Sistema').trim(),
      action: "UPDATE_USER",
      details: `Usuario actualizado: ${user.username} - Nombre: ${user.first_name} ${user.last_name} | Rol: ${user.role}`,
      ip_address: getClientIp(req)
    });

    res.json({ id: user.id, username: user.username, role: user.role, seller_code: user.seller_code, first_name: user.first_name, last_name: user.last_name });
  } catch (err) {
    console.error("Error actualizando usuario:", err);
    res.status(500).json({ message: "Error al actualizar usuario" });
  }
});

// DELETE eliminar usuario
router.delete("/users/:id", auth, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ message: "Usuario no encontrado" });
    
    await AuditLog.create({
      user_id: req.user.id,
      username: req.user.username || (req.user.first_name ? req.user.first_name + ' ' + (req.user.last_name || '') : 'Sistema').trim(),
      action: "DELETE_USER",
      details: `Usuario eliminado: ${user.username} (${user.role})`,
      ip_address: getClientIp(req)
    });

    await user.destroy();
    res.json({ message: "Usuario eliminado" });
  } catch (err) {
    res.status(500).json({ message: "Error al eliminar usuario" });
  }
});

// GET roles (base + personalizados guardados en Settings)
router.get("/roles", auth, async (req, res) => {
  try {
    const base = ["administrador", "vendedor", "soporte"];
    const setting = await Setting.findOne({ where: { key: "custom_roles" } });
    const custom = setting ? JSON.parse(setting.value) : [];
    res.json([...new Set([...base, ...custom])]);
  } catch {
    res.json(["administrador", "vendedor", "soporte"]);
  }
});

// POST crear rol personalizado
router.post("/roles", auth, async (req, res) => {
  try {
    if (!["administrador", "admin"].includes(req.user.role)) {
      return res.status(403).json({ message: "Sin permiso" });
    }
    const { role } = req.body;
    if (!role || !role.trim()) return res.status(400).json({ message: "Nombre de rol requerido" });
    const newRole = role.trim().toLowerCase();
    const base = ["administrador", "vendedor", "soporte", "admin"];
    if (base.includes(newRole)) return res.status(400).json({ message: "Ese rol ya existe" });

    const setting = await Setting.findOne({ where: { key: "custom_roles" } });
    const custom = setting ? JSON.parse(setting.value) : [];
    if (custom.includes(newRole)) return res.status(400).json({ message: "Ese rol ya existe" });

    custom.push(newRole);
    await Setting.upsert({ key: "custom_roles", value: JSON.stringify(custom) });

    await AuditLog.create({
      user_id: req.user.id,
      username: req.user.username || "",
      action: "CREATE_ROLE",
      details: `Rol creado: ${newRole}`,
      ip_address: getClientIp(req)
    });

    res.json({ message: "Rol creado", role: newRole });
  } catch (err) {
    console.error("Error creando rol:", err);
    res.status(500).json({ message: "Error al crear rol" });
  }
});

// GET permisos por rol
router.get("/permissions", auth, async (req, res) => {
  try {
    const roles = ["administrador", "vendedor", "soporte"];
    const availablePermissions = [
      "dashboard", "orders", "cargar_pedidos", "cartera_clientes",
      "cobros", "mis_cobros", "products", "categories", "clients",
      "vendedores", "chat", "reports", "audit", "settings", "catalogo"
    ];
    
    const result = {};
    for (const role of roles) {
      const setting = await Setting.findOne({ where: { key: `permissions_${role}` } });
      result[role] = setting ? JSON.parse(setting.value) : availablePermissions;
    }
    
    res.json({ rolePermissions: result, availablePermissions });
  } catch (err) {
    console.error("Error obteniendo permisos:", err);
    res.status(500).json({ message: "Error al obtener permisos" });
  }
});

// POST guardar permisos
router.post("/permissions", auth, async (req, res) => {
  try {
    const { role, permissions } = req.body;
    if (!role || !Array.isArray(permissions)) {
      return res.status(400).json({ message: "Datos inválidos" });
    }
    await Setting.upsert({
      key: `permissions_${role}`,
      value: JSON.stringify(permissions)
    });
    res.json({ message: "Permisos actualizados", role, permissions });
  } catch (err) {
    console.error("Error guardando permisos:", err);
    res.status(500).json({ message: "Error al guardar permisos" });
  }
});

// GET audit logs
router.get("/audit-logs", auth, async (req, res) => {
  try {
    const logs = await AuditLog.findAll({ order: [["createdAt", "DESC"]], limit: 200 });
    res.json(logs.map(log => ({
      id: log.id,
      user_id: log.user_id,
      username: log.username || 'Sistema',
      action: log.action,
      details: log.details,
      ip_address: log.ip_address || null,
      createdAt: log.createdAt,
      created_at: log.createdAt
    })));
  } catch (err) {
    res.status(500).json({ message: "Error al obtener logs" });
  }
});

// GET performance de TODOS los usuarios (vendedores + admins, excluye clients)
router.get("/sellers/performance", auth, async (req, res) => {
  try {
    const sellers = await User.findAll({
      where: { role: { [Op.ne]: "client" } },
      attributes: ["id", "username", "name", "seller_code", "first_name", "last_name", "role"]
    });
    const result = await Promise.all(sellers.map(async (seller) => {
      const orders = await Order.findAll({
        where: { UserId: seller.id },
        include: [{ model: OrderItem, include: [Product] }],
        order: [["createdAt", "DESC"]]
      });
      const active = orders.filter(o => ["approved", "dispatched", "collected"].includes(o.status));
      const total_sales = active.reduce((sum, o) => sum + o.total, 0);

      const productMap = {};
      for (const order of active) {
        for (const item of (order.OrderItems || [])) {
          const name = item.product_name || (item.Product ? item.Product.name : 'Desconocido');
          if (!productMap[name]) productMap[name] = 0;
          productMap[name] += item.quantity;
        }
      }
      const top_products = Object.entries(productMap)
        .map(([name, total_quantity]) => ({ name, total_quantity }))
        .sort((a, b) => b.total_quantity - a.total_quantity)
        .slice(0, 5);

      return {
        id: seller.id,
        username: (seller.first_name && seller.last_name)
          ? `${seller.first_name} ${seller.last_name}`.trim()
          : (seller.first_name || seller.last_name || seller.name || seller.username),
        seller_code: seller.seller_code,
        role: seller.role,
        total_orders: orders.length,
        total_sales,
        total_commissions: parseFloat((total_sales * 0.05).toFixed(2)),
        top_products,
        recent_orders: orders.slice(0, 5).map(o => ({
          id: o.id,
          customer_name: o.customer_name,
          business_name: o.business_name || o.customer_name,
          total: o.total,
          status: o.status,
          created_at: o.createdAt
        }))
      };
    }));
    res.json(result);
  } catch (err) {
    console.error("Error sellers performance:", err);
    res.status(500).json({ message: "Error" });
  }
});

// GET performance usuario individual
router.get("/sellers/:id/performance", auth, async (req, res) => {
  try {
    const orders = await Order.findAll({
      where: { UserId: parseInt(req.params.id) },
      include: [{ model: OrderItem, include: [Product] }],
      order: [["createdAt", "DESC"]]
    });
    const active = orders.filter(o => ["approved", "dispatched", "collected"].includes(o.status));
    const total_sales = active.reduce((sum, o) => sum + o.total, 0);

    const productMap = {};
    for (const order of active) {
      for (const item of (order.OrderItems || [])) {
        const name = item.product_name || (item.Product ? item.Product.name : 'Desconocido');
        if (!productMap[name]) productMap[name] = 0;
        productMap[name] += item.quantity;
      }
    }
    const top_products = Object.entries(productMap)
      .map(([name, total_quantity]) => ({ name, total_quantity }))
      .sort((a, b) => b.total_quantity - a.total_quantity)
      .slice(0, 5);

    res.json({
      total_orders: orders.length,
      total_sales,
      total_commissions: parseFloat((total_sales * 0.05).toFixed(2)),
      top_products,
      recent_orders: orders.slice(0, 10).map(o => ({
        id: o.id,
        customer_name: o.customer_name,
        business_name: o.business_name || o.customer_name,
        total: o.total,
        status: o.status,
        created_at: o.createdAt
      }))
    });
  } catch (err) {
    console.error("Error seller performance:", err);
    res.status(500).json({ message: "Error" });
  }
});

// ─── GET /api/admin/logs ──────────────────────────────────────────────────────
// Query params: type=combined|errors, lines=50, filter=ERROR|WARN|INFO
router.get("/logs", auth, (req, res) => {
  try {
    const type    = ['combined', 'errors'].includes(req.query.type) ? req.query.type : 'combined';
    const lines   = Math.min(parseInt(req.query.lines) || 100, 500);
    const filter  = req.query.filter ? req.query.filter.toUpperCase() : null;
    const logFile = path.join(__dirname, `../logs/${type}.log`);

    if (!fs.existsSync(logFile)) {
      return res.json({ logs: [], total: 0, file: type });
    }

    const content  = fs.readFileSync(logFile, 'utf8');
    let allLines   = content.trim().split('\n').filter(Boolean);

    if (filter) {
      allLines = allLines.filter(l => l.includes(` ${filter} `) || l.includes(`${filter}:`));
    }

    const lastLines = allLines.slice(-lines).reverse(); // más recientes primero
    res.json({ logs: lastLines, total: allLines.length, file: type });
  } catch (err) {
    res.status(500).json({ message: 'Error leyendo logs', error: err.message });
  }
});

// ─── DELETE /api/admin/logs?type=combined|errors ──────────────────────────────
router.delete("/logs", auth, (req, res) => {
  try {
    const type    = ['combined', 'errors'].includes(req.query.type) ? req.query.type : 'combined';
    const logFile = path.join(__dirname, `../logs/${type}.log`);
    if (fs.existsSync(logFile)) fs.writeFileSync(logFile, '');
    res.json({ message: `Log ${type} limpiado` });
  } catch (err) {
    res.status(500).json({ message: 'Error limpiando log', error: err.message });
  }
});

module.exports = router;
