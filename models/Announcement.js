const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Announcement = sequelize.define("Announcement", {
  title: { type: DataTypes.STRING, allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: false },
  target: {
    type: DataTypes.ENUM("all", "specific"),
    defaultValue: "all"
  },
  tenant_id: { type: DataTypes.INTEGER, allowNull: true }, // solo si target='specific'
  is_read_by: {
    type: DataTypes.JSONB,
    defaultValue: {}
    // { [tenantId]: "2026-05-24T..." }
  },
  expires_at: { type: DataTypes.DATE, allowNull: true }
});

module.exports = Announcement;
