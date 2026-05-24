const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Subscription = sequelize.define("Subscription", {
  tenant_id: { type: DataTypes.INTEGER, allowNull: false },
  plan_id: { type: DataTypes.INTEGER, allowNull: false },
  status: {
    type: DataTypes.ENUM("trialing", "active", "past_due", "cancelled"),
    defaultValue: "trialing"
  },
  current_period_start: { type: DataTypes.DATE, allowNull: true },
  current_period_end: { type: DataTypes.DATE, allowNull: true },
  amount_usd: { type: DataTypes.FLOAT, allowNull: true },
  payment_method: {
    type: DataTypes.ENUM("zelle", "usdt", "bank_transfer", "binance", "cash"),
    allowNull: true
  },
  payment_reference: { type: DataTypes.STRING, allowNull: true },
  paid_at: { type: DataTypes.DATE, allowNull: true },
  notes: { type: DataTypes.TEXT, allowNull: true }
});

module.exports = Subscription;
