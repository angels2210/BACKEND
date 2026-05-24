const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

// Modelo completamente separado de User — no tiene tenant_id
const SuperAdmin = sequelize.define("SuperAdmin", {
  email: { type: DataTypes.STRING, allowNull: false, unique: true },
  password: { type: DataTypes.STRING, allowNull: false },
  name: { type: DataTypes.STRING, allowNull: false }
});

module.exports = SuperAdmin;
