const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const Client = sequelize.define("Client", {
  // Identificación única del cliente
  identification: { type: DataTypes.STRING, allowNull: false },
  id_type:        { type: DataTypes.STRING, allowNull: true, defaultValue: 'V' },

  // Datos del negocio / persona
  business_name:  { type: DataTypes.STRING, allowNull: true, defaultValue: '' },
  customer_name:  { type: DataTypes.STRING, allowNull: true, defaultValue: '' },
  phone:          { type: DataTypes.STRING, allowNull: true, defaultValue: '' },
  address:        { type: DataTypes.STRING, allowNull: true, defaultValue: '' },
  manager_name:   { type: DataTypes.STRING, allowNull: true, defaultValue: '' },
  email:          { type: DataTypes.STRING, allowNull: true, defaultValue: '' },

  // Tipo: 'natural' | 'juridica'
  type: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'natural'
  },

  // Estado
  active: { type: DataTypes.BOOLEAN, defaultValue: true },

  // Vinculo con User registrado (opcional — si se registró en la web)
  UserId: { type: DataTypes.INTEGER, allowNull: true },

  // Vendedor que lo creó / es dueño de este cliente
  seller_id: { type: DataTypes.INTEGER, allowNull: true },

  // Notas internas
  notes: { type: DataTypes.TEXT, allowNull: true, defaultValue: '' },
  tenant_id: { type: DataTypes.INTEGER, allowNull: false }
});

module.exports = Client;
