const router = require("express").Router();
const { User, Order, OrderItem, Client } = require("../models");
const { Op } = require("sequelize");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const auth = require("../middleware/auth.middleware");
const { validate, schemas } = require("../middleware/validators");

const JWT_SECRET = process.env.JWT_SECRET || "allprosum33_secret_key";

// ─── HELPER: determina tipo desde identificación ───────────────────────────────
const getTypeFromId = (identification) => {
  if (!identification) return 'natural';
  const prefix = identification.charAt(0).toUpperCase();
  return (prefix === 'J' || prefix === 'G') ? 'juridica' : 'natural';
};

// ─── REGISTRO DE CLIENTE (web) ─────────────────────────────────────────────────
router.post("/register", validate(schemas.clientRegister), async (req, res) => {
  try {
    const { name, email, password, phone, address, type, identification } = req.body;

    if (!name || !email || !password || !identification) {
      return res.status(400).json({ success: false, message: "Faltan campos obligatorios" });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: "La contraseña debe tener al menos 6 caracteres" });
    }

    const existingEmail = await User.findOne({ where: { email, role: "client" } });
    if (existingEmail) {
      return res.status(400).json({ success: false, message: "El correo electrónico ya está registrado" });
    }

    const existingId = await User.findOne({ where: { identification, role: "client" } });
    if (existingId) {
      return res.status(400).json({ success: false, message: "La cédula/RIF ya está registrada" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      name, email,
      password: hashedPassword,
      phone: phone || null,
      address: address || null,
      type: type || "natural",
      identification,
      role: "client"
    });

    // Crear o vincular registro en Client
    const [client, created] = await Client.findOrCreate({
      where: { identification },
      defaults: {
        identification,
        id_type: identification.charAt(0),
        business_name: name,
        customer_name: name,
        phone: phone || '',
        address: address || '',
        type: type || getTypeFromId(identification),
        UserId: user.id,
        active: true
      }
    });

    // Si ya existía como cliente de vendedor, vincularlo con el User
    if (!created) {
      client.UserId = user.id;
      client.phone = phone || client.phone;
      client.address = address || client.address;
      await client.save();
    }

    const token = jwt.sign(
      { id: user.id, role: "client", email: user.email },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.status(201).json({
      success: true,
      message: "Cuenta creada exitosamente",
      token,
      user: {
        id: user.id, name: user.name, email: user.email,
        phone: user.phone, address: user.address,
        type: user.type, identification: user.identification, role: "client"
      }
    });
  } catch (err) {
    console.error("Error en registro de cliente:", err);
    res.status(500).json({ success: false, message: "Error interno del servidor" });
  }
});

// ─── LOGIN DE CLIENTE ──────────────────────────────────────────────────────────
router.post("/login", validate(schemas.clientLogin), async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, message: "Email y contraseña son requeridos" });
    }

    const client = await User.findOne({ where: { email, role: "client" } });
    if (!client) return res.status(401).json({ success: false, message: "Credenciales inválidas" });

    const validPassword = await bcrypt.compare(password, client.password);
    if (!validPassword) return res.status(401).json({ success: false, message: "Credenciales inválidas" });

    const token = jwt.sign(
      { id: client.id, role: "client", email: client.email },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      success: true, token,
      user: {
        id: client.id, name: client.name, email: client.email,
        phone: client.phone || null, address: client.address || null,
        type: client.type || "natural", identification: client.identification || null,
        role: "client"
      }
    });
  } catch (err) {
    console.error("Error en login de cliente:", err);
    res.status(500).json({ success: false, message: "Error interno del servidor" });
  }
});

// ─── VERIFICAR SI CLIENTE EXISTE (autocompletado en formulario de pedidos) ─────
router.get("/check", async (req, res) => {
  try {
    const { id_number, id_type } = req.query;
    if (!id_number || id_number.toString().length > 20) {
      return res.status(400).json({ message: 'Identificación inválida' });
    }
    // Si viene id_type, construir fullId combinado; si no, usar id_number directamente
    const fullId = id_type ? `${id_type}${id_number}` : id_number;

    // Buscar en tabla Client por identificación exacta o sin prefijo
    const client = await Client.findOne({
      where: {
        [Op.or]: [
          { identification: fullId },
          { identification: id_number } // por si acaso viene sin prefijo
        ]
      }
    });
    if (client) {
      return res.json({
        id: client.id,
        customer_name: client.customer_name || client.business_name || "",
        customer_phone: client.phone || "",
        business_name: client.business_name || "",
        address: client.address || "",
        manager_name: client.manager_name || ""
      });
    }

    // Fallback: buscar en órdenes (compatibilidad si migración no corrió aún)
    const lastOrder = await Order.findOne({
      where: {
        [Op.or]: [
          { customer_id_number: fullId },
          { customer_id_number: id_number }
        ]
      },
      order: [["createdAt", "DESC"]]
    });

    if (lastOrder) {
      return res.json({
        customer_name: lastOrder.customer_name || "",
        customer_phone: lastOrder.customer_phone || "",
        business_name: lastOrder.business_name || "",
        address: lastOrder.address || "",
        manager_name: lastOrder.manager_name || ""
      });
    }

    res.json(null);
  } catch (err) {
    console.error("Error verificando cliente:", err);
    res.status(500).json({ message: "Error al verificar cliente" });
  }
});

// ─── PERFIL DEL CLIENTE AUTENTICADO ───────────────────────────────────────────
router.get("/me", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ success: false, message: "No autorizado" });

    const decoded = jwt.verify(token, JWT_SECRET);
    const client = await User.findOne({ where: { id: decoded.id, role: "client" } });
    if (!client) return res.status(404).json({ success: false, message: "Cliente no encontrado" });

    res.json({
      success: true,
      user: {
        id: client.id, name: client.name, email: client.email,
        phone: client.phone || null, address: client.address || null,
        type: client.type || "natural", identification: client.identification || null,
        role: "client"
      }
    });
  } catch (err) {
    res.status(401).json({ success: false, message: "Token inválido" });
  }
});

// ─── CLIENTES POR VENDEDOR (cartera) ──────────────────────────────────────────
router.get("/by-seller/:sellerId", auth, async (req, res) => {
  try {
    const sellerId = parseInt(req.params.sellerId);

    const clients = await Client.findAll({
      where: { seller_id: sellerId, active: true },
      order: [["updatedAt", "DESC"]]
    });

    if (clients.length > 0) {
      // Deduplicar por identification (por si hubiera registros duplicados en BD)
      const seen = new Set();
      const unique = clients.filter(c => {
        const key = c.identification || c.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

      return res.json(unique.map(c => ({
        id: c.id,
        identification: c.identification,
        name: c.business_name || c.customer_name || '-',
        customer_name: c.customer_name || '-',
        phone: c.phone || '-',
        address: c.address || '-',
        manager_name: c.manager_name || '',
        last_order: c.updatedAt,
        registered: true,
        active: c.active
      })));
    }

    // Fallback solo si la tabla Client está completamente vacía para este vendedor:
    // construir desde Orders y deduplicar por identification
    const orders = await Order.findAll({
      where: { UserId: sellerId },
      attributes: ["customer_id_number", "customer_name", "customer_phone", "business_name", "address", "manager_name", "createdAt"],
      order: [["createdAt", "DESC"]]
    });

    const clientMap = new Map();
    for (const o of orders) {
      const key = o.customer_id_number || o.customer_name;
      if (key && !clientMap.has(key)) {
        clientMap.set(key, {
          identification: o.customer_id_number || '-',
          name: o.business_name || o.customer_name || '-',
          customer_name: o.customer_name || '-',
          phone: o.customer_phone || '-',
          address: o.address || '-',
          manager_name: o.manager_name || '',
          last_order: o.createdAt,
          registered: false
        });
      }
    }

    res.json(Array.from(clientMap.values()));
  } catch (err) {
    console.error("Error obteniendo cartera:", err);
    res.status(500).json({ message: "Error al obtener cartera de clientes" });
  }
});

// ─── BUSCAR CLIENTES DEL VENDEDOR (autocompletado) ────────────────────────────
router.get("/search-by-seller/:sellerId", auth, async (req, res) => {
  try {
    const sellerId = parseInt(req.params.sellerId);
    if (isNaN(sellerId)) return res.status(400).json({ message: 'ID inválido' });
    const q = (req.query.q || '').toString().slice(0, 100); // max 100 chars

    const where = { seller_id: sellerId, active: true };
    if (q) {
      where[Op.or] = [
        { business_name: { [Op.like]: `%${q}%` } },
        { customer_name: { [Op.like]: `%${q}%` } },
        { identification: { [Op.like]: `%${q}%` } }
      ];
    }

    const clients = await Client.findAll({ where, limit: 10, order: [["updatedAt", "DESC"]] });

    res.json(clients.map(c => ({
      id: c.id,
      identification: c.identification,
      name: c.business_name || c.customer_name || '',
      customer_name: c.customer_name || '',
      phone: c.phone || '',
      address: c.address || '',
      manager_name: c.manager_name || ''
    })));
  } catch (err) {
    console.error("Error buscando clientes:", err);
    res.status(500).json({ message: "Error al buscar clientes" });
  }
});

// ─── OBTENER TODOS LOS CLIENTES (admin) ───────────────────────────────────────
router.get("/", auth, async (req, res) => {
  try {
    const clients = await Client.findAll({
      order: [["createdAt", "DESC"]],
      include: [
        { model: User, as: "seller", attributes: ["id", "username", "first_name", "last_name", "seller_code"] }
      ]
    });

    res.json(clients.map(c => ({
      id: c.id,
      identification: c.identification,
      id_type: c.id_type,
      name: c.business_name || c.customer_name || '-',
      business_name: c.business_name || '',
      customer_name: c.customer_name || '',
      email: c.email || '-',
      phone: c.phone || '-',
      address: c.address || '-',
      manager_name: c.manager_name || '',
      type: c.type || getTypeFromId(c.identification),
      active: c.active !== false,
      registered: !!c.UserId,
      seller: c.seller ? {
        id: c.seller.id,
        name: `${c.seller.first_name || ''} ${c.seller.last_name || ''}`.trim() || c.seller.username,
        seller_code: c.seller.seller_code
      } : null,
      created_at: c.createdAt,
      updated_at: c.updatedAt
    })));
  } catch (err) {
    console.error("Error obteniendo clientes:", err);
    res.status(500).json({ message: "Error al obtener clientes" });
  }
});

// ─── TRANSFERIR CLIENTE A OTRO VENDEDOR (solo admin) ──────────────────────────
router.put("/:id/transfer", auth, async (req, res) => {
  try {
    // Solo roles no-vendedor pueden transferir (admin, administrador, soporte)
    if (req.user.role === 'vendedor' || req.user.role === 'client') {
      return res.status(403).json({ message: "Sin permisos para transferir clientes" });
    }

    const clientId = parseInt(req.params.id);
    const { seller_id } = req.body;

    if (!seller_id || isNaN(parseInt(seller_id))) {
      return res.status(400).json({ message: "seller_id es requerido" });
    }

    const client = await Client.findByPk(clientId);
    if (!client) return res.status(404).json({ message: "Cliente no encontrado" });

    // Verificar que el vendedor destino existe y tiene rol vendedor/admin
    const newSeller = await User.findOne({
      where: { id: parseInt(seller_id), role: ['vendedor', 'admin'] }
    });
    if (!newSeller) return res.status(404).json({ message: "Vendedor no encontrado" });

    const previousSellerId = client.seller_id;
    client.seller_id = newSeller.id;
    await client.save();

    res.json({
      success: true,
      message: `Cliente transferido a ${newSeller.first_name || newSeller.username}`,
      client: {
        id: client.id,
        name: client.business_name || client.customer_name,
        seller: {
          id: newSeller.id,
          name: `${newSeller.first_name || ''} ${newSeller.last_name || ''}`.trim() || newSeller.username,
          seller_code: newSeller.seller_code
        },
        previous_seller_id: previousSellerId
      }
    });
  } catch (err) {
    console.error("Error transfiriendo cliente:", err);
    res.status(500).json({ message: "Error al transferir cliente" });
  }
});

// ─── ACTUALIZAR CLIENTE ────────────────────────────────────────────────────────
router.put("/:id", auth, validate(schemas.clientUpdate), async (req, res) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) return res.status(404).json({ message: "Cliente no encontrado" });

    const {
      name, business_name, customer_name, email,
      phone, address, manager_name, type, identification, active
    } = req.body;

    // 'name' es alias de business_name para compatibilidad con el frontend
    if (name !== undefined)          client.business_name = name;
    if (business_name !== undefined) client.business_name = business_name;
    if (customer_name !== undefined) client.customer_name = customer_name;
    if (email !== undefined)         client.email = email || '';
    if (phone !== undefined)         client.phone = phone || '';
    if (address !== undefined)       client.address = address || '';
    if (manager_name !== undefined)  client.manager_name = manager_name || '';
    if (type !== undefined)          client.type = type;
    if (identification !== undefined) client.identification = identification;
    if (active !== undefined)        client.active = active;

    await client.save();

    res.json({
      id: client.id,
      identification: client.identification,
      name: client.business_name || client.customer_name,
      business_name: client.business_name,
      customer_name: client.customer_name,
      email: client.email,
      phone: client.phone,
      address: client.address,
      manager_name: client.manager_name,
      type: client.type,
      active: client.active,
      registered: !!client.UserId
    });
  } catch (err) {
    console.error("Error actualizando cliente:", err);
    if (err.name === "SequelizeUniqueConstraintError") {
      return res.status(400).json({ message: "La identificación ya está en uso por otro cliente" });
    }
    res.status(500).json({ message: "Error al actualizar cliente" });
  }
});

// ─── ELIMINAR CLIENTE ──────────────────────────────────────────────────────────
router.delete("/:id", auth, async (req, res) => {
  try {
    const client = await Client.findByPk(req.params.id);
    if (!client) return res.status(404).json({ message: "Cliente no encontrado" });

    // Desvincular pedidos (preservar historial, no eliminar órdenes)
    await Order.update({ ClientId: null }, { where: { ClientId: client.id } });

    await client.destroy();
    res.json({ message: "Cliente eliminado correctamente" });
  } catch (err) {
    console.error("Error eliminando cliente:", err);
    res.status(500).json({ message: "Error al eliminar cliente" });
  }
});

// ─── PEDIDOS DEL CLIENTE ───────────────────────────────────────────────────────
router.get("/:id/orders", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ success: false, message: "No autorizado" });

    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.id !== parseInt(req.params.id) && decoded.role !== "client") {
      return res.status(403).json({ message: "No autorizado" });
    }

    const userClient = await User.findOne({ where: { id: req.params.id, role: "client" } });
    if (!userClient) return res.json([]);

    const orders = await Order.findAll({
      where: {
        [Op.or]: [
          { customer_id_number: userClient.identification },
          ...(userClient.email ? [{ customer_email: userClient.email }] : [])
        ]
      },
      order: [["createdAt", "DESC"]],
      include: [{ model: OrderItem, as: "items", required: false }]
    });

    res.json(orders.map(o => ({
      id: o.id, total: o.total, status: o.status,
      created_at: o.createdAt, payment_method: o.payment_method,
      items: (o.items || []).map(item => ({
        id: item.id, product_name: item.product_name,
        quantity: item.quantity, price: item.price
      }))
    })));
  } catch (err) {
    console.error("Error obteniendo pedidos del cliente:", err);
    res.json([]);
  }
});

// ─── CREAR CLIENTE DIRECTO (compatibilidad) ────────────────────────────────────
router.post("/", auth, validate(schemas.clientCreate), async (req, res) => {
  try {
    const { customer_name, customer_id_number, customer_id_type } = req.body;
    const fullId = `${customer_id_type}${customer_id_number}`;
    const [client] = await Client.findOrCreate({
      where: { identification: fullId },
      defaults: {
        identification: fullId,
        id_type: customer_id_type,
        customer_name: customer_name || fullId,
        business_name: customer_name || fullId,
        type: getTypeFromId(fullId),
        active: true
      }
    });
    res.json({ id: client.id, name: client.business_name || client.customer_name });
  } catch (err) {
    res.status(500).json({ message: "Error al crear cliente" });
  }
});

module.exports = router;
