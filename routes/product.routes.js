const router = require("express").Router();
const { Op } = require("sequelize");
const { Product, Category } = require("../models");
const auth = require("../middleware/auth.middleware");
const { validate, schemas } = require("../middleware/validators");
const { checkPlanLimit } = require("../middleware/planLimits.middleware");

async function resolveCategoryId(categoryName, tenantId) {
  if (!categoryName) return null;
  const cat = await Category.findOne({ where: { name: categoryName, tenant_id: tenantId } });
  return cat ? cat.id : null;
}

// ── POST /products ─────────────────────────────────────────────────────────────
router.post("/", auth, validate(schemas.product), async (req, res) => {
  try {
    const { category, ...rest } = req.body;
    const category_id = await resolveCategoryId(category, req.tenant.id);
    const product = await Product.create({ ...rest, category_id, tenant_id: req.tenant.id });
    res.json(product);
  } catch (err) {
    res.status(500).json({ message: "Error al crear producto" });
  }
});

// ── GET /products/search?q=texto&limit=8 ──────────────────────────────────────
router.get("/search", async (req, res) => {
  try {
    const { q = "", limit = 8 } = req.query;
    const trimmed = q.trim();
    if (trimmed.length < 2) return res.json([]);

    const products = await Product.findAll({
      where: {
        name: { [Op.iLike]: `%${trimmed}%` },
        tenant_id: req.tenant.id
      },
      include: [{ model: Category, attributes: ["name"] }],
      limit: Math.min(parseInt(limit) || 8, 20),
      order: [["name", "ASC"]]
    });

    res.json(products.map(p => ({
      id:               p.id,
      name:             p.name,
      price:            p.price,
      bulk_price:       p.bulk_price ?? null,
      image_url:        p.image_url ?? null,
      category:         p.Category ? p.Category.name : null,
      stock:            p.stock ?? null,
      sale_type:        p.sale_type ?? "unit",
      units_per_bulk:   p.units_per_bulk ?? null,
      commission_rate:  p.commission_rate ?? 0.05,
    })));
  } catch (err) {
    console.error("[search] Error:", err);
    res.status(500).json({ message: "Error al buscar productos" });
  }
});

// ── GET /products ──────────────────────────────────────────────────────────────
router.get("/", async (req, res) => {
  try {
    const products = await Product.findAll({
      where: { tenant_id: req.tenant.id },
      include: [{ model: Category, attributes: ["name"] }]
    });
    res.json(products.map(p => ({ ...p.toJSON(), category: p.Category ? p.Category.name : null })));
  } catch (err) {
    res.status(500).json({ message: "Error al obtener productos" });
  }
});

// ── GET /products/:id ──────────────────────────────────────────────────────────
router.get("/:id", async (req, res) => {
  try {
    const product = await Product.findOne({
      where: { id: req.params.id, tenant_id: req.tenant.id },
      include: [{ model: Category, attributes: ["name"] }]
    });
    if (!product) return res.status(404).json({ message: "Producto no encontrado" });
    res.json({ ...product.toJSON(), category: product.Category ? product.Category.name : null });
  } catch (err) {
    res.status(500).json({ message: "Error al obtener producto" });
  }
});

// ── PUT /products/:id ──────────────────────────────────────────────────────────
router.put("/:id", auth, validate(schemas.productUpdate), async (req, res) => {
  try {
    const product = await Product.findOne({ where: { id: req.params.id, tenant_id: req.tenant.id } });
    if (!product) return res.status(404).json({ message: "Producto no encontrado" });

    const { category, category_id: _ignore, ...rest } = req.body;
    const category_id = await resolveCategoryId(category, req.tenant.id);
    await product.update({ ...rest, category_id });
    res.json(product);
  } catch (err) {
    res.status(500).json({ message: "Error al actualizar producto" });
  }
});

// ── DELETE /products/:id ───────────────────────────────────────────────────────
router.delete("/:id", auth, async (req, res) => {
  try {
    const product = await Product.findOne({ where: { id: req.params.id, tenant_id: req.tenant.id } });
    if (!product) return res.status(404).json({ message: "Producto no encontrado" });
    await product.destroy();
    res.json({ message: "Producto eliminado", id: req.params.id });
  } catch (err) {
    res.status(500).json({ message: "Error al eliminar producto" });
  }
});

module.exports = router;
