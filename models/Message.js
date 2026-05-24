const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Message = sequelize.define("Message", {
  session_id: {
    type: DataTypes.STRING,
    allowNull: false
  },
  role: {
    type: DataTypes.ENUM('user', 'model', 'admin'),
    allowNull: false,
    defaultValue: 'user'
  },
  content: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  session_status: {
    type: DataTypes.ENUM('active', 'archived'),
    allowNull: false,
    defaultValue: 'active'
  },
  archived_at: {
    type: DataTypes.DATE,
    allowNull: true,
    defaultValue: null
  },
  tenant_id: { type: DataTypes.INTEGER, allowNull: false }
});

module.exports = Message;
