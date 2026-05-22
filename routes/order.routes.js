const router = require("express").Router();
const { Op } = require("sequelize");
const { Order, OrderItem, Product, User, Client } = require("../models");
const auth = require("../middleware/auth.middleware");
const { validate, schemas } = require("../middleware/validators");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

// ─── Multer: guardar comprobantes de pago ────────────────────────────────────
const receiptStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, "../uploads/receipts");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
    cb(null, `receipt_order_${req.params.id}_${Date.now()}${ext}`);
  }
});
const uploadReceipt = multer({
  storage: receiptStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Solo se permiten imágenes (jpg, png, webp)"));
  }
});
// ─────────────────────────────────────────────────────────────────────────────

// Crear pedido
router.post("/", auth, validate(schemas.orderCreate), async (req, res) => {
  try {
    const {
      customer_name, customer_phone, customer_id_number, customer_id_type,
      business_name, address, manager_name, seller_name_code,
      payment_method, payment_reference, credit_days, apply_discount, items, register_client
    } = req.body;

    let total = 0;
    const order = await Order.create({
      UserId: req.user.id,
      customer_name, customer_phone, customer_id_number, customer_id_type,
      business_name, address, manager_name, seller_name_code,
      payment_method, payment_reference, credit_days, apply_discount,
      total: 0, status: 'pending'
    });

    for (let item of (items || [])) {
      const product = await Product.findByPk(item.product_id);
      if (!product) continue;

      const discount = item.discount || 0;
      const isBulk = item.is_bulk && product.bulk_price;
      const originalPrice = isBulk ? product.bulk_price : product.price;
      const finalPrice = originalPrice * (1 - discount / 100);
      const subtotal = finalPrice * item.quantity;
      total += subtotal;

      // commission_rate: prioridad al que viene del frontend, luego al del producto en DB, default 5%
      const commissionRate = item.commission_rate || product.commission_rate || 0.05;

      const productName = item.display_name || (isBulk ? `${product.name} (Bulto)` : product.name);

      await OrderItem.create({
        OrderId: order.id,
        ProductId: product.id,
        product_name: productName,
        quantity: item.quantity,
        price: finalPrice,
        original_price: originalPrice,
        discount: discount,
        commission_rate: commissionRate
      });

      product.stock -= item.quantity;
      await product.save();
    }

    order.total = total;
    await order.save();

    // ─── Crear o actualizar Client automáticamente si viene customer_id_number ───
    if (customer_id_number) {
      const fullId = customer_id_number;
      try {
        try {
          await Client.sequelize.query(
            `CREATE UNIQUE INDEX IF NOT EXISTS clients_identification_unique ON "Clients" (identification)`
          );
        } catch (_) { /* ya existe */ }

        let client = await Client.findOne({ where: { identification: fullId } });

        if (!client) {
          client = await Client.create({
            identification: fullId,
            id_type: customer_id_type || 'V',
            business_name: business_name || customer_name || '',
            customer_name: customer_name || '',
            phone: customer_phone || '',
            address: address || '',
            manager_name: manager_name || '',
            type: (fullId.charAt(0).toUpperCase() === 'J' || fullId.charAt(0).toUpperCase() === 'G') ? 'juridica' : 'natural',
            seller_id: req.user.id,
            active: true
          });
        } else {
          await Client.update({
            business_name: business_name || client.business_name,
            customer_name: customer_name || client.customer_name,
            phone: customer_phone || client.phone,
            address: address || client.address,
            manager_name: manager_name || client.manager_name,
            seller_id: req.user.id
          }, { where: { id: client.id } });
        }

        order.ClientId = client.id;
        await order.save();
      } catch (clientErr) {
        console.error("Advertencia: no se pudo crear/actualizar Client:", clientErr.message);
      }
    }
    // ────────────────────────────────────────────────────────────────────────

    res.json({ success: true, message: "Orden creada", orderId: order.id });
  } catch (err) {
    console.error("Error creando orden:", err);
    res.status(500).json({ success: false, message: "Error al crear orden" });
  }
});

// Obtener todos los pedidos
router.get("/", auth, async (req, res) => {
  try {
    const where = req.user.role === 'vendedor' ? { UserId: req.user.id } : {};
    const orders = await Order.findAll({
      where,
      include: [
        { model: OrderItem, include: [Product] },
        { model: User, attributes: ['id', 'username', 'name', 'first_name', 'last_name', 'seller_code'] }
      ],
      order: [['createdAt', 'DESC']]
    });

    const formatted = orders.map(order => ({
      id: order.id,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      customer_id_number: order.customer_id_number,
      business_name: order.business_name,
      address: order.address,
      manager_name: order.manager_name,
      seller_name_code: order.seller_name_code,
      seller_name: order.User ? (`${order.User.first_name || ''} ${order.User.last_name || ''}`.trim() || order.User.name || order.User.username || 'N/A') : 'N/A',
      seller_code: order.User?.seller_code || 'N/A',
      seller_username: order.User?.username || 'N/A',
      total: order.total,
      payment_method: order.payment_method,
      payment_reference: order.payment_reference,
      payment_receipt: order.payment_receipt,
      credit_days: order.credit_days,
      status: order.status,
      created_at: order.createdAt,
      items: (order.OrderItems || []).map(item => ({
        id: item.id,
        product_name: item.product_name || (item.Product ? item.Product.name : ''),
        quantity: item.quantity,
        price: item.price,
        original_price: item.original_price || item.price,
        discount: item.discount || 0,
        commission_rate: item.commission_rate || (item.Product ? item.Product.commission_rate : null) || 0.05
      }))
    }));

    res.json(formatted);
  } catch (err) {
    console.error("Error obteniendo órdenes:", err);
    res.status(500).json({ message: "Error al obtener órdenes" });
  }
});

// ─── CUENTAS POR COBRAR — crédito (dispatched/collected) + contado (approved) ─
// IMPORTANTE: debe ir ANTES de /:id para que Express no lo confunda
router.get("/accounts-receivable", auth, async (req, res) => {
  try {
    // Crédito: pedidos despachados o cobrados
    const creditOrders = await Order.findAll({
      where: { payment_method: 'credito', status: ['dispatched', 'collected'] },
      include: [
        { model: OrderItem, include: [Product] },
        { model: User, attributes: ['id', 'username', 'first_name', 'last_name', 'seller_code'] }
      ],
      order: [['dispatched_at', 'ASC']]
    });

    // Contado: pedidos aprobados (pendientes de entrega/cobro físico)
    // Excluye los que ya fueron cobrados (collected)
    const contadoOrders = await Order.findAll({
      where: {
        payment_method: { [Op.in]: ['contado', 'transferencia', 'pago_movil'] },
        status: { [Op.in]: ['approved', 'collected'] }
      },
      include: [
        { model: OrderItem, include: [Product] },
        { model: User, attributes: ['id', 'username', 'first_name', 'last_name', 'seller_code'] }
      ],
      order: [['createdAt', 'ASC']]
    });

    const now = new Date();

    const formatCredit = (order) => {
      const dispatchedAt = order.dispatched_at ? new Date(order.dispatched_at) : new Date(order.createdAt);
      const dueDate = new Date(dispatchedAt);
      dueDate.setDate(dueDate.getDate() + (order.credit_days || 1));
      const msLeft = dueDate - now;
      const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));

      let colorStatus = 'white';
      if (order.status === 'collected') colorStatus = 'green';
      else if (daysLeft < 0) colorStatus = 'red';
      else if (daysLeft <= 2) colorStatus = 'yellow';

      return {
        id: order.id,
        UserId: order.UserId,
        customer_name: order.customer_name,
        business_name: order.business_name,
        customer_id_number: order.customer_id_number,
        customer_phone: order.customer_phone,
        address: order.address,
        seller_name: order.User ? (`${order.User.first_name || ''} ${order.User.last_name || ''}`.trim() || order.User.username) : 'N/A',
        seller_code: order.User?.seller_code || '',
        total: order.total,
        credit_days: order.credit_days,
        payment_method: order.payment_method,
        payment_reference: order.payment_reference,
        payment_receipt: order.payment_receipt,
        collection_reference: order.collection_reference,
        status: order.status,
        dispatched_at: order.dispatched_at,
        collected_at: order.collected_at,
        due_date: dueDate.toISOString(),
        days_left: daysLeft,
        color_status: colorStatus,
        created_at: order.createdAt,
        commission_generated: order.commission_generated || false,
        items: (order.OrderItems || []).map(item => ({
          id: item.id,
          product_name: item.product_name || (item.Product ? item.Product.name : ''),
          quantity: item.quantity,
          price: item.price,
          discount: item.discount || 0,
          commission_rate: item.commission_rate || (item.Product ? item.Product.commission_rate : null) || 0.05
        }))
      };
    };

    const formatContado = (order) => {
      // Para contado: colorStatus verde si collected, blanco si solo aprobado
      let colorStatus = order.status === 'collected' ? 'green' : 'white';

      return {
        id: order.id,
        UserId: order.UserId,
        customer_name: order.customer_name,
        business_name: order.business_name,
        customer_id_number: order.customer_id_number,
        customer_phone: order.customer_phone,
        address: order.address,
        seller_name: order.User ? (`${order.User.first_name || ''} ${order.User.last_name || ''}`.trim() || order.User.username) : 'N/A',
        seller_code: order.User?.seller_code || '',
        total: order.total,
        credit_days: null,
        payment_method: order.payment_method,
        payment_reference: order.payment_reference,
        payment_receipt: order.payment_receipt,
        collection_reference: order.collection_reference,
        status: order.status,
        dispatched_at: null,
        collected_at: order.collected_at,
        due_date: null,
        days_left: null,
        color_status: colorStatus,
        created_at: order.createdAt,
        commission_generated: order.commission_generated || false,
        items: (order.OrderItems || []).map(item => ({
          id: item.id,
          product_name: item.product_name || (item.Product ? item.Product.name : ''),
          quantity: item.quantity,
          price: item.price,
          discount: item.discount || 0,
          commission_rate: item.commission_rate || (item.Product ? item.Product.commission_rate : null) || 0.05
        }))
      };
    };

    const formatted = [
      ...creditOrders.map(formatCredit),
      ...contadoOrders.map(formatContado)
    ];

    res.json(formatted);
  } catch (err) {
    console.error("Error obteniendo cuentas por cobrar:", err);
    res.status(500).json({ message: "Error al obtener cuentas por cobrar" });
  }
});

// Obtener pedido por ID
router.get("/:id", auth, async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.id, {
      include: [
        { model: OrderItem, include: [Product] },
        { model: User, attributes: ['id', 'username', 'name', 'first_name', 'last_name', 'seller_code'] }
      ]
    });
    if (!order) return res.status(404).json({ message: "Orden no encontrada" });

    res.json({
      id: order.id,
      customer_name: order.customer_name,
      customer_phone: order.customer_phone,
      customer_id_number: order.customer_id_number,
      business_name: order.business_name,
      address: order.address,
      manager_name: order.manager_name,
      seller_name_code: order.seller_name_code,
      seller_name: order.User ? (`${order.User.first_name || ''} ${order.User.last_name || ''}`.trim() || order.User.name || order.User.username || 'N/A') : 'N/A',
      seller_code: order.User?.seller_code || 'N/A',
      seller_username: order.User?.username || 'N/A',
      total: order.total,
      payment_method: order.payment_method,
      payment_reference: order.payment_reference || '',
      payment_receipt: order.payment_receipt,
      credit_days: order.credit_days,
      status: order.status,
      created_at: order.createdAt,
      items: (order.OrderItems || []).map(item => ({
        id: item.id,
        product_name: item.product_name || (item.Product ? item.Product.name : ''),
        quantity: item.quantity,
        price: item.price,
        original_price: item.original_price || item.price,
        discount: item.discount || 0,
        commission_rate: item.commission_rate || (item.Product ? item.Product.commission_rate : null) || 0.05
      }))
    });
  } catch (err) {
    res.status(500).json({ message: "Error al obtener orden" });
  }
});

// Actualizar estado
router.put("/:id/status", auth, validate(schemas.status), async (req, res) => {
  try {
    const { status } = req.body;
    const order = await Order.findByPk(req.params.id, {
      include: [{ model: OrderItem }]
    });
    if (!order) return res.status(404).json({ message: "Orden no encontrada" });

    if (status === 'approved' && order.status !== 'approved') {
      // Descontar stock
      for (const item of order.OrderItems) {
        const product = await Product.findByPk(item.ProductId);
        if (product) {
          const newStock = product.stock - item.quantity;
          product.stock = newStock < 0 ? 0 : newStock;
          await product.save();
        }
      }
      // Guardar fecha de aprobación para que las comisiones de contado
      // se clasifiquen por la semana en que realmente se aprobó el pedido,
      // no por cuando fue creado (puede ser de otra semana).
      order.approved_at = new Date();
    }

    if (status === 'rejected' && order.status === 'approved') {
      for (const item of order.OrderItems) {
        const product = await Product.findByPk(item.ProductId);
        if (product) {
          product.stock = product.stock + item.quantity;
          await product.save();
        }
      }
    }

    order.status = status;
    await order.save();
    res.json({ message: "Estado actualizado", status });
  } catch (err) {
    console.error("Error actualizando estado:", err);
    res.status(500).json({ message: "Error al actualizar estado" });
  }
});

// Actualizar referencia de pago
router.put("/:id/payment-reference", auth, validate(schemas.paymentRef), async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.id);
    if (!order) return res.status(404).json({ message: "Orden no encontrada" });
    order.payment_reference = req.body.payment_reference || req.body.reference || '';
    await order.save();
    res.json({ message: "Referencia actualizada", payment_reference: order.payment_reference });
  } catch (err) {
    res.status(500).json({ message: "Error al actualizar referencia" });
  }
});

// Eliminar pedido
router.delete("/:id", auth, async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.id, {
      include: [{ model: OrderItem }]
    });
    if (!order) return res.status(404).json({ message: "Pedido no encontrado" });

    if (order.status !== 'rejected') {
      for (const item of order.OrderItems) {
        const product = await Product.findByPk(item.ProductId);
        if (product) {
          product.stock += item.quantity;
          await product.save();
        }
      }
    }

    await OrderItem.destroy({ where: { OrderId: order.id } });
    await order.destroy();

    res.json({ message: "Pedido anulado y eliminado correctamente" });
  } catch (err) {
    console.error("Error anulando pedido:", err);
    res.status(500).json({ message: "Error al anular pedido" });
  }
});

// Editar pedido completo
router.put("/:id/edit", auth, async (req, res) => {
  try {
    const { payment_method, payment_reference, apply_discount, items } = req.body;

    const order = await Order.findByPk(req.params.id, {
      include: [{ model: OrderItem }]
    });
    if (!order) return res.status(404).json({ message: "Pedido no encontrada" });

    for (const item of order.OrderItems) {
      const product = await Product.findByPk(item.ProductId);
      if (product) {
        product.stock += item.quantity;
        await product.save();
      }
    }

    await OrderItem.destroy({ where: { OrderId: order.id } });

    let total = 0;
    for (const item of (items || [])) {
      const product = await Product.findByPk(item.product_id);
      if (!product) continue;

      const discount = item.discount || 0;
      const originalPrice = product.price;
      const finalPrice = originalPrice * (1 - discount / 100);
      const subtotal = finalPrice * item.quantity;
      total += subtotal;

      // FIX #3: conservar commission_rate al editar — antes se perdía y quedaba null
      const commissionRate = item.commission_rate || product.commission_rate || 0.05;

      await OrderItem.create({
        OrderId: order.id,
        ProductId: product.id,
        product_name: item.display_name || product.name,
        quantity: item.quantity,
        price: finalPrice,
        original_price: originalPrice,
        discount: discount,
        commission_rate: commissionRate
      });

      product.stock -= item.quantity;
      await product.save();
    }

    order.payment_method = payment_method || order.payment_method;
    order.payment_reference = payment_reference || order.payment_reference;
    order.apply_discount = apply_discount ?? order.apply_discount;
    order.total = total;
    await order.save();

    res.json({ message: "Pedido actualizado correctamente", orderId: order.id });
  } catch (err) {
    console.error("Error editando pedido:", err);
    res.status(500).json({ message: "Error al editar pedido" });
  }
});

// ─── DESPACHAR pedido a crédito ───────────────────────────────────────────────
router.put("/:id/dispatch", auth, async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.id, {
      include: [{ model: OrderItem }]
    });
    if (!order) return res.status(404).json({ message: "Orden no encontrada" });
    if (order.payment_method !== 'credito') {
      return res.status(400).json({ message: "Solo pedidos a crédito usan despacho" });
    }
    if (order.status === 'dispatched' || order.status === 'collected') {
      return res.status(400).json({ message: "Este pedido ya fue despachado" });
    }

    if (order.status !== 'approved') {
      for (const item of order.OrderItems) {
        const product = await Product.findByPk(item.ProductId);
        if (product) {
          product.stock = Math.max(0, product.stock - item.quantity);
          await product.save();
        }
      }
    }

    order.status = 'dispatched';
    order.dispatched_at = new Date();
    await order.save();
    res.json({ message: "Pedido despachado", status: order.status, dispatched_at: order.dispatched_at });
  } catch (err) {
    console.error("Error despachando pedido:", err);
    res.status(500).json({ message: "Error al despachar pedido" });
  }
});

// ─── REGISTRAR COBRO ──────────────────────────────────────────────────────────
// Aplica tanto a crédito (dispatched → collected) como contado (approved → collected)
// En ambos casos genera la comisión al vendedor en este momento.
router.put("/:id/collect", auth, validate(schemas.collect), async (req, res) => {
  try {
    const { collection_reference, apply_same_day_discount } = req.body;
    const order = await Order.findByPk(req.params.id, {
      include: [{ model: OrderItem }]
    });
    if (!order) return res.status(404).json({ message: "Orden no encontrada" });

    const isContado = ['contado', 'transferencia', 'pago_movil'].includes(order.payment_method);
    const isCredito = order.payment_method === 'credito';

    // Validar estado según tipo de pago
    if (isCredito && order.status !== 'dispatched') {
      return res.status(400).json({ message: "El pedido a crédito debe estar despachado para registrar cobro" });
    }
    if (isContado && order.status !== 'approved') {
      return res.status(400).json({ message: "El pedido de contado debe estar aprobado para confirmar entrega" });
    }
    if (order.status === 'collected') {
      return res.status(400).json({ message: "Este pedido ya fue cobrado" });
    }

    // Calcular descuento del 5% solo para credito si pago el mismo dia
    let discountApplied = false;
    let discountAmount = 0;
    if (isCredito && apply_same_day_discount) {
      discountAmount = parseFloat((Number(order.total) * 0.05).toFixed(2));
      discountApplied = true;
    }

    // Marcar como cobrado
    order.status = 'collected';
    order.collected_at = new Date();
    order.collection_reference = collection_reference || '';
    order.commission_generated = true;
    if (discountApplied) {
      order.same_day_discount = discountAmount;
    }
    await order.save();

    res.json({
      message: isContado ? "Entrega confirmada y cobro registrado ✅" : "Cobro registrado ✅",
      status: order.status,
      collected_at: order.collected_at,
      discount_applied: discountApplied,
      discount_amount: discountAmount,
      amount_collected: discountApplied
        ? parseFloat((Number(order.total) - discountAmount).toFixed(2))
        : Number(order.total)
    });
  } catch (err) {
    console.error("Error registrando cobro:", err);
    res.status(500).json({ message: "Error al registrar cobro" });
  }
});

// ─── SUBIR COMPROBANTE DE PAGO ────────────────────────────────────────────────
router.post("/:id/upload-receipt", auth, uploadReceipt.single("receipt"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "No se recibió ningún archivo" });

    const order = await Order.findByPk(req.params.id);
    if (!order) return res.status(404).json({ message: "Orden no encontrada" });

    if (order.payment_receipt) {
      const oldPath = path.join(__dirname, "../uploads/receipts", path.basename(order.payment_receipt));
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }

    const receiptUrl = `/api/uploads/receipts/${req.file.filename}`;
    order.payment_receipt = receiptUrl;
    await order.save();

    res.json({ success: true, payment_receipt: receiptUrl });
  } catch (err) {
    console.error("Error subiendo comprobante:", err);
    res.status(500).json({ message: "Error al subir comprobante" });
  }
});

module.exports = router;
