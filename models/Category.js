const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Category = sequelize.define("Category", {
  name: { type: DataTypes.STRING, allowNull: false },
  tenant_id: { type: DataTypes.INTEGER, allowNull: false }
});

module.exports = Category;