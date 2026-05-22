const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const AuditLog = sequelize.define("AuditLog", {
  user_id: { type: DataTypes.INTEGER, allowNull: true },
  username: { type: DataTypes.STRING, allowNull: true },
  action: DataTypes.STRING,
  details: DataTypes.TEXT,
  ip_address: DataTypes.STRING
});

module.exports = AuditLog;