const router = require("express").Router();
const { Product, Category } = require("../models");
const auth = require("../middleware/auth.middleware");
const { validate, schemas } = require("../middleware/validators");

// Helper: convierte nombre de categoría → category_id
async function resolveCategoryId(categoryName) {
  if (!categoryName) return null;
  const cat = await Category.findOne({ where: { name: categoryName } });
  return cat ? cat.id : null;
}

router.post("/", auth, validate(schemas.product), async (req, res) => {
  try {
    const { category, ...rest } = req.body;
    const category_id = await resolveCategoryId(category);
    const product = await Product.create({ ...rest, category_id });
    res.json(product);
  } catch (err) {
    res.status(500).json({ message: "Error al crear producto" });
  }
});

router.get("/", async (req, res) => {
  try {
    const products = await Product.findAll({
      include: [{ model: Category, attributes: ["name"] }]
    });

    // Devuelve los productos con el campo "category" como texto
    const result = products.map(p => ({
      ...p.toJSON(),
      category: p.Category ? p.Category.name : null
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ message: "Error al obtener productos" });
  }
});

router.put("/:id", auth, validate(schemas.productUpdate), async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);
    if (!product) return res.status(404).json({ message: "Producto no encontrado" });

    const { category, category_id: _ignore, ...rest } = req.body;
    const category_id = await resolveCategoryId(category);
    await product.update({ ...rest, category_id });
    res.json(product);
  } catch (err) {
    res.status(500).json({ message: "Error al actualizar producto" });
  }
});

router.delete("/:id", auth, async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);
    if (!product) return res.status(404).json({ message: "Producto no encontrado" });
    await product.destroy();
    res.json({ message: "Producto eliminado", id: req.params.id });
  } catch (err) {
    res.status(500).json({ message: "Error al eliminar producto" });
  }
});

module.exports = router;