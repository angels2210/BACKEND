const router = require("express").Router();
const { Order, OrderItem, Client, User } = require("../models");
const { Op } = require("sequelize");
const auth = require("../middleware/auth.middleware");

// GET /api/reports/receivables — cuentas por cobrar (pedidos a crédito no cobrados)
router.get("/receivables", auth, async (req, res) => {
  try {
    const creditOrders = await Order.findAll({
      where: {
        tenant_id: req.tenant.id,
        payment_method: "credito",
        status: { [Op.in]: ["approved", "dispatched"] }
      },
      include: [
        { model: User, attributes: ["id", "first_name", "last_name", "username", "seller_code"] }
      ],
      order: [["dispatched_at", "ASC"]]
    });

    const now = Date.now();
    const buckets = { current: [], "30_60": [], "60_90": [], "90_plus": [] };

    for (const order of creditOrders) {
      const baseDate = order.dispatched_at ? new Date(order.dispatched_at) : new Date(order.createdAt);
      const daysOutstanding = Math.floor((now - baseDate.getTime()) / (1000 * 60 * 60 * 24));
      const sellerName = order.User
        ? `${order.User.first_name || ""} ${order.User.last_name || ""}`.trim() || order.User.username
        : order.seller_name_code || "Sin vendedor";

      const row = {
        id: order.id,
        customer_name: order.business_name || order.customer_name,
        total: order.total,
        days_outstanding: daysOutstanding,
        seller: sellerName,
        dispatched_at: order.dispatched_at || order.createdAt,
        credit_days: order.credit_days || 0
      };

      if (daysOutstanding <= 30)       buckets.current.push(row);
      else if (daysOutstanding <= 60)  buckets["30_60"].push(row);
      else if (daysOutstanding <= 90)  buckets["60_90"].push(row);
      else                             buckets["90_plus"].push(row);
    }

    const sum = (arr: any[]) => arr.reduce((s, r) => s + r.total, 0);

    res.json({
      buckets,
      totals: {
        current:  parseFloat(sum(buckets.current).toFixed(2)),
        "30_60":  parseFloat(sum(buckets["30_60"]).toFixed(2)),
        "60_90":  parseFloat(sum(buckets["60_90"]).toFixed(2)),
        "90_plus": parseFloat(sum(buckets["90_plus"]).toFixed(2)),
        grand_total: parseFloat((sum(buckets.current) + sum(buckets["30_60"]) + sum(buckets["60_90"]) + sum(buckets["90_plus"])).toFixed(2))
      }
    });
  } catch (err) {
    console.error("[reports/receivables]", err);
    res.status(500).json({ message: "Error al obtener cuentas por cobrar" });
  }
});

// GET /api/orders/map-view?date=YYYY-MM-DD — pedidos del día para mapa de rutas
router.get("/orders/map-view", auth, async (req, res) => {
  try {
    const date = req.query.date ? new Date(req.query.date as string) : new Date();
    const startOfDay = new Date(date); startOfDay.setHours(0, 0, 0, 0);
    const endOfDay   = new Date(date); endOfDay.setHours(23, 59, 59, 999);

    const orders = await Order.findAll({
      where: {
        tenant_id: req.tenant.id,
        status: "dispatched",
        dispatched_at: { [Op.between]: [startOfDay, endOfDay] }
      },
      include: [
        { model: User, attributes: ["id", "first_name", "last_name", "seller_code"] }
      ],
      attributes: ["id", "customer_name", "business_name", "address", "total", "customer_phone", "status"]
    });

    res.json(orders.map(o => ({
      id: o.id,
      customer_name: o.business_name || o.customer_name,
      address: o.address,
      total: o.total,
      phone: o.customer_phone,
      seller: o.User ? `${o.User.first_name || ""} ${o.User.last_name || ""}`.trim() : "Sin vendedor"
    })));
  } catch (err) {
    res.status(500).json({ message: "Error al obtener vista de mapa" });
  }
});

module.exports = router;
