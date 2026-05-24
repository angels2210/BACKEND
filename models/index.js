const User = require("./User");
const Category = require("./Category");
const Product = require("./Product");
const Order = require("./Order");
const OrderItem = require("./OrderItem");
const Message = require("./Message");
const Setting = require("./Setting");
const AuditLog = require("./AuditLog");
const Client = require("./Client");

// ─── Modelos SaaS ─────────────────────────────────────────────────────────────
const Plan = require("./Plan");
const Tenant = require("./Tenant");
const Subscription = require("./Subscription");
const SuperAdmin = require("./SuperAdmin");
const Announcement = require("./Announcement");
const SupportTicket = require("./SupportTicket");

// ─── Asociaciones Tenant ↔ Plan ───────────────────────────────────────────────
Tenant.belongsTo(Plan, { foreignKey: "plan_id", as: "Plan" });
Plan.hasMany(Tenant, { foreignKey: "plan_id" });

// ─── Asociaciones Subscription ────────────────────────────────────────────────
Tenant.hasMany(Subscription, { foreignKey: "tenant_id" });
Subscription.belongsTo(Tenant, { foreignKey: "tenant_id" });
Subscription.belongsTo(Plan, { foreignKey: "plan_id" });
Plan.hasMany(Subscription, { foreignKey: "plan_id" });

// ─── Asociaciones SupportTicket ───────────────────────────────────────────────
Tenant.hasMany(SupportTicket, { foreignKey: "tenant_id" });
SupportTicket.belongsTo(Tenant, { foreignKey: "tenant_id" });

// ─── Asociaciones existentes (sin cambios) ────────────────────────────────────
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

// ─── Asociaciones Client ──────────────────────────────────────────────────────
Client.hasMany(Order, { foreignKey: "ClientId", as: "orders" });
Order.belongsTo(Client, { foreignKey: "ClientId", as: "client" });

User.hasOne(Client, { foreignKey: "UserId", as: "clientProfile" });
Client.belongsTo(User, { foreignKey: "UserId", as: "user" });

User.hasMany(Client, { foreignKey: "seller_id", as: "cartera" });
Client.belongsTo(User, { foreignKey: "seller_id", as: "seller" });

module.exports = {
  User, Product, Order, OrderItem, Message, Category, Setting, AuditLog, Client,
  Plan, Tenant, Subscription, SuperAdmin, Announcement, SupportTicket
};
