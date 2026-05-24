const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Plan = sequelize.define("Plan", {
  name: { type: DataTypes.STRING, allowNull: false },
  slug: { type: DataTypes.STRING, allowNull: false, unique: true },
  price_usd: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
  max_users: { type: DataTypes.INTEGER, allowNull: true },       // NULL = ilimitado
  max_orders_month: { type: DataTypes.INTEGER, allowNull: true }, // NULL = ilimitado
  features: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {}
    // Ejemplo: { ai_chat: true, reports: true, whatsapp: false, route_planning: false, scheduled_reports: false }
  },
  is_active: { type: DataTypes.BOOLEAN, defaultValue: true }
});

module.exports = Plan;
