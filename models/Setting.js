const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Setting = sequelize.define("Setting", {
  key: { type: DataTypes.STRING, allowNull: false },
  value: { type: DataTypes.TEXT, allowNull: true },
  tenant_id: { type: DataTypes.INTEGER, allowNull: false }
});

module.exports = Setting;
