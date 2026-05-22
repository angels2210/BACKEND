const Joi = require('joi');

// ─── Middleware genérico de validación ────────────────────────────────────────
const validate = (schema) => (req, res, next) => {
  const { error } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
  if (error) {
    const messages = error.details.map(d => d.message).join(', ');
    return res.status(400).json({ success: false, message: messages });
  }
  next();
};

// ─── AUTH ─────────────────────────────────────────────────────────────────────
const loginSchema = Joi.object({
  username: Joi.string().max(100).optional(),
  email:    Joi.string().email().max(150).optional(),
  password: Joi.string().min(1).max(200).required(),
}).or('username', 'email'); // al menos uno requerido

const clientLoginSchema = Joi.object({
  email:    Joi.string().email().max(150).required(),
  password: Joi.string().min(1).max(200).required(),
});

const clientRegisterSchema = Joi.object({
  name:           Joi.string().min(2).max(150).required(),
  email:          Joi.string().email().max(150).required(),
  password:       Joi.string().min(6).max(200).required(),
  phone:          Joi.string().max(20).optional().allow('', null),
  address:        Joi.string().max(300).optional().allow('', null),
  type:           Joi.string().valid('natural', 'juridica').optional(),
  identification: Joi.string().min(2).max(30).required(),
});

// ─── PRODUCTOS ────────────────────────────────────────────────────────────────
const productSchema = Joi.object({
  name:            Joi.string().min(1).max(150).required(),
  description:     Joi.string().max(500).optional().allow('', null),
  price:           Joi.number().positive().required(),
  bulk_price:      Joi.number().positive().optional().allow(null),
  units_per_bulk:  Joi.number().integer().positive().optional().allow(null),
  sale_type:       Joi.string().valid('unit', 'bulk', 'both').optional().default('unit'),
  stock:           Joi.number().integer().min(0).required(),
  category:        Joi.string().max(100).optional().allow('', null),
  image_url:       Joi.string().uri().max(500).optional().allow('', null),
  commission_rate: Joi.number().min(0).max(1).optional().default(0.05),
});

const productUpdateSchema = productSchema.fork(
  ['name', 'price', 'stock'],
  field => field.optional()
);

// ─── CLIENTES ─────────────────────────────────────────────────────────────────
const clientCreateSchema = Joi.object({
  name:              Joi.string().max(150).optional().allow('', null),
  business_name:     Joi.string().max(150).optional().allow('', null),
  customer_name:     Joi.string().max(150).optional().allow('', null),
  customer_id_number:Joi.string().max(30).optional().allow('', null),
  customer_id_type:  Joi.string().valid('V','E','J','G').optional(),
  identification:    Joi.string().min(2).max(30).optional().allow('', null),
  id_type:           Joi.string().valid('V','E','J','G').optional(),
  email:             Joi.string().email().max(150).optional().allow('', null),
  phone:             Joi.string().max(20).optional().allow('', null),
  address:           Joi.string().max(300).optional().allow('', null),
  manager_name:      Joi.string().max(150).optional().allow('', null),
  type:              Joi.string().valid('natural', 'juridica').optional(),
  seller_id:         Joi.number().integer().optional().allow(null),
  active:            Joi.boolean().optional(),
});

const clientUpdateSchema = Joi.object({
  name:           Joi.string().max(150).optional().allow('', null),
  business_name:  Joi.string().max(150).optional().allow('', null),
  customer_name:  Joi.string().max(150).optional().allow('', null),
  email:          Joi.string().email().max(150).optional().allow('', null),
  phone:          Joi.string().max(20).optional().allow('', null),
  address:        Joi.string().max(300).optional().allow('', null),
  manager_name:   Joi.string().max(150).optional().allow('', null),
  type:           Joi.string().valid('natural', 'juridica').optional(),
  identification: Joi.string().min(2).max(30).optional().allow('', null),
  active:         Joi.boolean().optional(),
});

// ─── ÓRDENES ─────────────────────────────────────────────────────────────────
const orderItemSchema = Joi.object({
  product_id:      Joi.number().integer().positive().required(),
  quantity:        Joi.number().integer().positive().required(),
  discount:        Joi.number().min(0).max(100).optional().default(0),
  is_bulk:         Joi.boolean().optional().default(false),
  display_name:    Joi.string().max(150).optional().allow('', null),
  commission_rate: Joi.number().min(0).max(1).optional(),
  item_key:        Joi.string().max(100).optional().allow('', null),
});

const orderCreateSchema = Joi.object({
  customer_name:      Joi.string().min(1).max(150).required(),
  customer_phone:     Joi.string().max(20).optional().allow('', null),
  customer_id_number: Joi.string().max(30).optional().allow('', null),
  customer_id_type:   Joi.string().valid('V','E','J','G').optional(),
  business_name:      Joi.string().max(150).optional().allow('', null),
  address:            Joi.string().max(300).optional().allow('', null),
  manager_name:       Joi.string().max(150).optional().allow('', null),
  seller_name_code:   Joi.string().max(50).optional().allow('', null),
  payment_method:     Joi.string().valid('contado','transferencia','pago_movil','credito').required(),
  payment_reference:  Joi.string().max(100).optional().allow('', null),
  credit_days:        Joi.number().integer().min(0).max(60).optional().default(0),
  apply_discount:     Joi.boolean().optional().default(false),
  register_client:    Joi.boolean().optional().default(true),
  items:              Joi.array().items(orderItemSchema).min(1).required(),
});

const collectSchema = Joi.object({
  collection_reference:    Joi.string().max(100).optional().allow('', null),
  apply_same_day_discount: Joi.boolean().optional().default(false),
});

const statusSchema = Joi.object({
  status: Joi.string().valid('pending','approved','dispatched','collected','cancelled','rejected').required(),
});

const paymentRefSchema = Joi.object({
  payment_reference: Joi.string().min(1).max(100).required(),
});

module.exports = {
  validate,
  schemas: {
    login:           loginSchema,
    clientLogin:     clientLoginSchema,
    clientRegister:  clientRegisterSchema,
    product:         productSchema,
    productUpdate:   productUpdateSchema,
    clientCreate:    clientCreateSchema,
    clientUpdate:    clientUpdateSchema,
    orderCreate:     orderCreateSchema,
    collect:         collectSchema,
    status:          statusSchema,
    paymentRef:      paymentRefSchema,
  }
};
