const router = require('express').Router();
const { Op } = require('sequelize');
const { Order, OrderItem, User } = require('../models');
const auth = require('../middleware/auth.middleware');
const sequelize = require('../config/database');

// ─────────────────────────────────────────────────────────────────────────────
// UTILIDADES DE SEMANA (lunes 00:00 → viernes 23:59:59)
// ─────────────────────────────────────────────────────────────────────────────

function getWeekBounds(date) {
  const d = new Date(date);
  const day = d.getDay(); // 0=dom,1=lun,...,5=vie,6=sab
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  const monday = new Date(d);
  monday.setDate(d.getDate() - daysSinceMonday);
  monday.setHours(0, 0, 0, 0);
  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);
  friday.setHours(23, 59, 59, 999);
  return { monday, friday };
}

function weekKey(date) {
  const { monday } = getWeekBounds(date);
  const y = monday.getFullYear();
  const start = new Date(y, 0, 1);
  const wn = Math.ceil(((monday - start) / 86400000 + start.getDay() + 1) / 7);
  return `${y}-W${String(wn).padStart(2, '0')}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// CREAR TABLA SI NO EXISTE (sin migraciones)
// ─────────────────────────────────────────────────────────────────────────────

async function ensureTable() {
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS "CommissionCuts" (
      "id"            SERIAL PRIMARY KEY,
      "seller_id"     INTEGER NOT NULL,
      "week_key"      VARCHAR(12) NOT NULL,
      "week_start"    TIMESTAMPTZ NOT NULL,
      "week_end"      TIMESTAMPTZ NOT NULL,
      "total_paid"    DECIMAL(14,2) NOT NULL DEFAULT 0,
      "total_pending" DECIMAL(14,2) NOT NULL DEFAULT 0,
      "total_amount"  DECIMAL(14,2) NOT NULL DEFAULT 0,
      "commission_count" INTEGER NOT NULL DEFAULT 0,
      "closed"        BOOLEAN NOT NULL DEFAULT FALSE,
      "closed_at"     TIMESTAMPTZ,
      "created_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      "updated_at"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE("seller_id", "week_key")
    )
  `).catch(() => {});
}

// ─────────────────────────────────────────────────────────────────────────────
// CALCULAR COMISIONES DE UN VENDEDOR EN UN RANGO
//
// REGLA DE NEGOCIO:
//   - Una sola fila por pedido (comisión = suma de todos sus items)
//   - Comisión "pagada" SOLO cuando status = 'collected'
//   - collected → se clasifica por collected_at (fecha del cobro)
//   - approved/dispatched → se clasifica por createdAt (aún no cobrado)
// ─────────────────────────────────────────────────────────────────────────────

async function calcCommissionsForRange(sellerId, start, end) {
  // Pedidos cobrados en este rango (por fecha de cobro)
  const collectedOrders = await Order.findAll({
    where: {
      UserId: sellerId,
      status: 'collected',
      collected_at: { [Op.between]: [start, end] }
    },
    include: [{ model: OrderItem }]
  });

  // Pedidos pendientes creados en este rango (aún no cobrados)
  const pendingOrders = await Order.findAll({
    where: {
      UserId: sellerId,
      status: { [Op.in]: ['approved', 'dispatched'] },
      createdAt: { [Op.between]: [start, end] }
    },
    include: [{ model: OrderItem }]
  });

  const orders = [...collectedOrders, ...pendingOrders];

  let totalPaid = 0;
  let totalPending = 0;
  const rows = [];

  for (const order of orders) {
    // Sumar comisión de todos los items del pedido en una sola fila
    let orderCommission = 0;
    for (const item of (order.OrderItems || [])) {
      const rate = Number(item.commission_rate) || 0.05;
      orderCommission += Math.round(Number(item.price) * Number(item.quantity) * rate * 100) / 100;
    }
    orderCommission = Math.round(orderCommission * 100) / 100;

    const isPaid = order.status === 'collected';

    if (isPaid) totalPaid += orderCommission;
    else totalPending += orderCommission;

    rows.push({
      id: order.id,
      order_id: order.id,
      business_name: order.business_name || order.customer_name || 'Sin nombre',
      customer_name: order.customer_name || '',
      payment_method: order.payment_method,
      order_total: Number(order.total),
      amount: orderCommission,
      status: isPaid ? 'paid' : 'pending',
      collected_at: order.collected_at || null,
      created_at: order.createdAt,
      // Desglose por producto para el modal
      items: (order.OrderItems || []).map(item => {
        const rate = Number(item.commission_rate) || 0.05;
        const itemCommission = Math.round(Number(item.price) * Number(item.quantity) * rate * 100) / 100;
        return {
          product_name: item.product_name || 'Producto',
          quantity: Number(item.quantity),
          price: Number(item.price),
          commission_rate: rate,
          commission_amount: itemCommission
        };
      })
    });
  }

  return {
    rows,
    totalPaid: Math.round(totalPaid * 100) / 100,
    totalPending: Math.round(totalPending * 100) / 100
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CIERRE AUTOMÁTICO DE SEMANA
// ─────────────────────────────────────────────────────────────────────────────

async function autoClosePassedWeeks(sellerId) {
  const today = new Date();
  const { monday: thisMonday } = getWeekBounds(today);

  const oldest = await Order.findOne({
    where: { UserId: sellerId },
    order: [['createdAt', 'ASC']],
    attributes: ['createdAt']
  });
  if (!oldest) return;

  let cursor = new Date(oldest.createdAt);
  cursor.setHours(0, 0, 0, 0);

  while (true) {
    const { monday, friday } = getWeekBounds(cursor);
    if (friday >= thisMonday) break;

    const wk = weekKey(monday);
    const [existing] = await sequelize.query(
      `SELECT id, closed FROM "CommissionCuts" WHERE seller_id = :sid AND week_key = :wk LIMIT 1`,
      { replacements: { sid: sellerId, wk }, type: require('sequelize').QueryTypes.SELECT }
    );

    if (!existing || !existing.closed) {
      const { rows, totalPaid, totalPending } = await calcCommissionsForRange(sellerId, monday, friday);
      await sequelize.query(`
        INSERT INTO "CommissionCuts"
          (seller_id, week_key, week_start, week_end, total_paid, total_pending, total_amount, commission_count, closed, closed_at, created_at, updated_at)
        VALUES
          (:sid, :wk, :ws, :we, :tp, :tpend, :ta, :cnt, TRUE, :ca, NOW(), NOW())
        ON CONFLICT (seller_id, week_key) DO UPDATE SET
          total_paid = EXCLUDED.total_paid,
          total_pending = EXCLUDED.total_pending,
          total_amount = EXCLUDED.total_amount,
          commission_count = EXCLUDED.commission_count,
          closed = TRUE,
          closed_at = EXCLUDED.closed_at,
          updated_at = NOW()
      `, {
        replacements: {
          sid: sellerId, wk,
          ws: monday.toISOString(),
          we: friday.toISOString(),
          tp: totalPaid,
          tpend: totalPending,
          ta: Math.round((totalPaid + totalPending) * 100) / 100,
          cnt: rows.length,
          ca: friday.toISOString()
        }
      });
    }

    cursor = new Date(monday);
    cursor.setDate(monday.getDate() + 7);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// RUTAS
// ─────────────────────────────────────────────────────────────────────────────

// GET /commissions/:sellerId
router.get('/:sellerId', auth, async (req, res) => {
  try {
    await ensureTable();
    const sellerId = parseInt(req.params.sellerId);

    if (req.user.id !== sellerId && !['administrador', 'admin'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Sin permiso' });
    }

    await autoClosePassedWeeks(sellerId);

    const { monday, friday } = getWeekBounds(new Date());
    const { rows } = await calcCommissionsForRange(sellerId, monday, friday);
    res.json(rows);
  } catch (err) {
    console.error('Error comisiones:', err);
    res.status(500).json({ message: 'Error al obtener comisiones' });
  }
});

// GET /commissions/:sellerId/cuts — historial de cortes cerrados
router.get('/:sellerId/cuts', auth, async (req, res) => {
  try {
    await ensureTable();
    const sellerId = parseInt(req.params.sellerId);

    if (req.user.id !== sellerId && !['administrador', 'admin'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Sin permiso' });
    }

    await autoClosePassedWeeks(sellerId);

    const cuts = await sequelize.query(
      `SELECT * FROM "CommissionCuts" WHERE seller_id = :sid AND closed = TRUE ORDER BY week_start DESC`,
      { replacements: { sid: sellerId }, type: require('sequelize').QueryTypes.SELECT }
    );

    res.json(cuts);
  } catch (err) {
    console.error('Error cuts:', err);
    res.status(500).json({ message: 'Error al obtener cortes' });
  }
});

// GET /commissions/:sellerId/cuts/:weekKey — detalle de un corte
router.get('/:sellerId/cuts/:weekKey', auth, async (req, res) => {
  try {
    await ensureTable();
    const sellerId = parseInt(req.params.sellerId);
    const wk = req.params.weekKey;

    // Validar formato YYYY-Wnn
    if (!/^\d{4}-W\d{2}$/.test(wk)) {
      return res.status(400).json({ message: 'Formato de semana inválido' });
    }

    if (req.user.id !== sellerId && !['administrador', 'admin'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Sin permiso' });
    }

    const [cut] = await sequelize.query(
      `SELECT * FROM "CommissionCuts" WHERE seller_id = :sid AND week_key = :wk LIMIT 1`,
      { replacements: { sid: sellerId, wk }, type: require('sequelize').QueryTypes.SELECT }
    );

    if (!cut) return res.status(404).json({ message: 'Corte no encontrado' });

    const { rows } = await calcCommissionsForRange(
      sellerId,
      new Date(cut.week_start),
      new Date(cut.week_end)
    );

    res.json({ cut, commissions: rows });
  } catch (err) {
    console.error('Error cut detail:', err);
    res.status(500).json({ message: 'Error al obtener detalle' });
  }
});

// POST /commissions/:sellerId/close-week — cierre manual (solo admin)
router.post('/:sellerId/close-week', auth, async (req, res) => {
  try {
    await ensureTable();
    const sellerId = parseInt(req.params.sellerId);

    if (!['administrador', 'admin'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Solo el administrador puede cerrar cortes' });
    }

    const targetDate = req.body.date ? new Date(req.body.date) : new Date();
    const { monday, friday } = getWeekBounds(targetDate);
    const wk = weekKey(targetDate);

    const { rows, totalPaid, totalPending } = await calcCommissionsForRange(sellerId, monday, friday);
    const totalAmount = Math.round((totalPaid + totalPending) * 100) / 100;

    await sequelize.query(`
      INSERT INTO "CommissionCuts"
        (seller_id, week_key, week_start, week_end, total_paid, total_pending, total_amount, commission_count, closed, closed_at, created_at, updated_at)
      VALUES
        (:sid, :wk, :ws, :we, :tp, :tpend, :ta, :cnt, TRUE, NOW(), NOW(), NOW())
      ON CONFLICT (seller_id, week_key) DO UPDATE SET
        total_paid = EXCLUDED.total_paid,
        total_pending = EXCLUDED.total_pending,
        total_amount = EXCLUDED.total_amount,
        commission_count = EXCLUDED.commission_count,
        closed = TRUE,
        closed_at = NOW(),
        updated_at = NOW()
    `, {
      replacements: {
        sid: sellerId, wk,
        ws: monday.toISOString(), we: friday.toISOString(),
        tp: totalPaid, tpend: totalPending, ta: totalAmount, cnt: rows.length
      }
    });

    res.json({
      message: 'Corte registrado correctamente',
      week_key: wk,
      week_start: monday,
      week_end: friday,
      total_paid: totalPaid,
      total_pending: totalPending,
      total_amount: totalAmount,
      commission_count: rows.length
    });
  } catch (err) {
    console.error('Error close week:', err);
    res.status(500).json({ message: 'Error al cerrar corte' });
  }
});

// POST /commissions/close-all-week — cierra todos los vendedores (admin)
// IMPORTANTE: va ANTES de /:sellerId para que Express no confunda la ruta
router.post('/close-all-week', auth, async (req, res) => {
  try {
    await ensureTable();
    if (!['administrador', 'admin'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Sin permiso' });
    }

    const targetDate = req.body.date ? new Date(req.body.date) : new Date();
    const { monday, friday } = getWeekBounds(targetDate);
    const wk = weekKey(targetDate);

    const sellers = await User.findAll({
      where: { role: { [Op.in]: ['vendedor', 'seller'] } }
    });

    const results = [];
    for (const seller of sellers) {
      const { rows, totalPaid, totalPending } = await calcCommissionsForRange(seller.id, monday, friday);
      const totalAmount = Math.round((totalPaid + totalPending) * 100) / 100;

      await sequelize.query(`
        INSERT INTO "CommissionCuts"
          (seller_id, week_key, week_start, week_end, total_paid, total_pending, total_amount, commission_count, closed, closed_at, created_at, updated_at)
        VALUES
          (:sid, :wk, :ws, :we, :tp, :tpend, :ta, :cnt, TRUE, NOW(), NOW(), NOW())
        ON CONFLICT (seller_id, week_key) DO UPDATE SET
          total_paid = EXCLUDED.total_paid,
          total_pending = EXCLUDED.total_pending,
          total_amount = EXCLUDED.total_amount,
          commission_count = EXCLUDED.commission_count,
          closed = TRUE, closed_at = NOW(), updated_at = NOW()
      `, {
        replacements: {
          sid: seller.id, wk,
          ws: monday.toISOString(), we: friday.toISOString(),
          tp: totalPaid, tpend: totalPending, ta: totalAmount, cnt: rows.length
        }
      });
      results.push({ seller_id: seller.id, username: seller.username, total_amount: totalAmount });
    }

    res.json({ message: `Corte registrado para ${results.length} vendedor(es)`, week_key: wk, results });
  } catch (err) {
    console.error('Error close all:', err);
    res.status(500).json({ message: 'Error al cerrar cortes globales' });
  }
});

module.exports = router;
