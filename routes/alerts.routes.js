const router = require("express").Router();
const { Product, Setting } = require("../models");
const { Op } = require("sequelize");
const auth = require("../middleware/auth.middleware");

// GET /api/alerts/low-stock — productos bajo el umbral configurado
router.get("/low-stock", auth, async (req, res) => {
  try {
    const setting = await Setting.findOne({ where: { key: "stock_alerts", tenant_id: req.tenant.id } });
    const config = setting ? JSON.parse(setting.value) : { enabled: true, threshold: 10 };

    if (!config.enabled) return res.json([]);

    const products = await Product.findAll({
      where: {
        tenant_id: req.tenant.id,
        stock: { [Op.lte]: config.threshold }
      },
      attributes: ["id", "name", "stock", "image_url"],
      order: [["stock", "ASC"]]
    });

    res.json({
      threshold: config.threshold,
      count: products.length,
      products: products.map(p => ({
        id: p.id,
        name: p.name,
        stock: p.stock,
        image_url: p.image_url,
        critical: p.stock === 0
      }))
    });
  } catch (err) {
    res.status(500).json({ message: "Error al obtener alertas de inventario" });
  }
});

module.exports = router;
