const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const SupportTicket = sequelize.define("SupportTicket", {
  tenant_id: { type: DataTypes.INTEGER, allowNull: false },
  subject: { type: DataTypes.STRING, allowNull: false },
  body: { type: DataTypes.TEXT, allowNull: false },
  status: {
    type: DataTypes.ENUM("open", "in_progress", "resolved", "closed"),
    defaultValue: "open"
  },
  priority: {
    type: DataTypes.ENUM("low", "medium", "high"),
    defaultValue: "medium"
  },
  // Respuestas como array JSON: [{ role: 'tenant'|'superadmin', content, createdAt }]
  messages: { type: DataTypes.JSONB, defaultValue: [] }
});

module.exports = SupportTicket;
