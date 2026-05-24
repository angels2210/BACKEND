const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const OrderItem = sequelize.define("OrderItem", {
  product_name: { type: DataTypes.STRING, defaultValue: '' },
  quantity: DataTypes.INTEGER,
  price: DataTypes.FLOAT,                                          // precio final (con descuento)
  original_price: { type: DataTypes.FLOAT, defaultValue: null },  // precio original sin descuento
  discount: { type: DataTypes.INTEGER, defaultValue: 0 },         // % de descuento (0, 5 o 7)
  is_bulk: { type: DataTypes.BOOLEAN, allowNull: true, defaultValue: false },
  commission_rate: { type: DataTypes.FLOAT, allowNull: true, defaultValue: 0.05 },
  tenant_id: { type: DataTypes.INTEGER, allowNull: false }
});

module.exports = OrderItem;
