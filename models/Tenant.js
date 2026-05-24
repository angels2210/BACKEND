const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Tenant = sequelize.define("Tenant", {
  name: { type: DataTypes.STRING, allowNull: false },
  slug: { type: DataTypes.STRING, allowNull: false, unique: true },
  rif: { type: DataTypes.STRING, allowNull: true },
  email: { type: DataTypes.STRING, allowNull: false },
  phone: { type: DataTypes.STRING, allowNull: true },
  address: { type: DataTypes.STRING, allowNull: true },
  city: { type: DataTypes.STRING, allowNull: true },
  status: {
    type: DataTypes.ENUM("trial", "active", "suspended", "cancelled"),
    defaultValue: "trial"
  },
  plan_id: { type: DataTypes.INTEGER, allowNull: true },
  trial_ends_at: { type: DataTypes.DATE, allowNull: true },
  // Branding por tenant
  logo_url: { type: DataTypes.STRING, allowNull: true },
  primary_color: { type: DataTypes.STRING, allowNull: true, defaultValue: "#0F158F" },
  accent_color: { type: DataTypes.STRING, allowNull: true, defaultValue: "#6366f1" },
  company_display_name: { type: DataTypes.STRING, allowNull: true },
  // Notas internas del owner
  notes: { type: DataTypes.TEXT, allowNull: true }
});

module.exports = Tenant;
