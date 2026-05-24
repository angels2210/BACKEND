const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Product = sequelize.define("Product", {
  name: DataTypes.STRING,
  description: DataTypes.TEXT,
  price: DataTypes.FLOAT,
  bulk_price: { type: DataTypes.FLOAT, allowNull: true, defaultValue: null },
  stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  image_url: { type: DataTypes.STRING, allowNull: true },
  category_id: { type: DataTypes.INTEGER, allowNull: true },
  sale_type: {
    type: DataTypes.ENUM('unit', 'bulk', 'both'),
    allowNull: false,
    defaultValue: 'unit'
  },
  units_per_bulk: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: null
  },
  commission_rate: {
    type: DataTypes.FLOAT,
    allowNull: true,
    defaultValue: 0.05
  },
  tenant_id: { type: DataTypes.INTEGER, allowNull: false }
});

Product.associate = (models) => {
  Product.belongsTo(models.Category, { foreignKey: "category_id" });
};

module.exports = Product;










