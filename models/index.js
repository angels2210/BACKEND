const User = require("./User");
const Category = require("./Category");
const Product = require("./Product");
const Order = require("./Order");
const OrderItem = require("./OrderItem");
const Message = require("./Message");
const Setting = require("./Setting");
const AuditLog = require("./AuditLog");
const Client = require("./Client");

// ─── Asociaciones existentes (sin cambios) ───────────────────────────────────
User.hasMany(Order);
Order.belongsTo(User);

Order.hasMany(OrderItem);
OrderItem.belongsTo(Order);

Product.hasMany(OrderItem);
OrderItem.belongsTo(Product);

User.hasMany(Message);
Message.belongsTo(User);

Product.belongsTo(Category, { foreignKey: "category_id" });
Category.hasMany(Product, { foreignKey: "category_id" });

User.hasMany(AuditLog);
AuditLog.belongsTo(User);

// ─── Nuevas asociaciones con Client ──────────────────────────────────────────

// Un cliente puede tener muchos pedidos
Client.hasMany(Order, { foreignKey: "ClientId", as: "orders" });
Order.belongsTo(Client, { foreignKey: "ClientId", as: "client" });

// Un cliente puede estar vinculado a un User registrado (opcional)
User.hasOne(Client, { foreignKey: "UserId", as: "clientProfile" });
Client.belongsTo(User, { foreignKey: "UserId", as: "user" });

// Un vendedor puede tener muchos clientes en su cartera
User.hasMany(Client, { foreignKey: "seller_id", as: "cartera" });
Client.belongsTo(User, { foreignKey: "seller_id", as: "seller" });

module.exports = { User, Product, Order, OrderItem, Message, Category, Setting, AuditLog, Client };
