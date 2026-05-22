require('dotenv').config();
const sequelize = require('./config/database');

async function migrate() {
  console.log('─── Agregando commission_rate a Products y OrderItems ───');

  // 1. Agregar a Products
  const [prodCols] = await sequelize.query(`
    SELECT column_name FROM information_schema.columns 
    WHERE table_name = 'Products' AND column_name = 'commission_rate'
  `);
  if (prodCols.length === 0) {
    await sequelize.query(`ALTER TABLE "Products" ADD COLUMN "commission_rate" FLOAT DEFAULT 0.05`);
    console.log('✓ commission_rate agregada a Products (default 0.05)');
  } else {
    console.log('✓ commission_rate ya existe en Products');
  }

  // 2. Agregar a OrderItems
  const [itemCols] = await sequelize.query(`
    SELECT column_name FROM information_schema.columns 
    WHERE table_name = 'OrderItems' AND column_name = 'commission_rate'
  `);
  if (itemCols.length === 0) {
    await sequelize.query(`ALTER TABLE "OrderItems" ADD COLUMN "commission_rate" FLOAT DEFAULT 0.05`);
    console.log('✓ commission_rate agregada a OrderItems (default 0.05)');
  } else {
    console.log('✓ commission_rate ya existe en OrderItems');
  }

  // 3. Sincronizar OrderItems existentes desde Products
  await sequelize.query(`
    UPDATE "OrderItems" oi
    SET commission_rate = p.commission_rate
    FROM "Products" p
    WHERE oi."ProductId" = p.id
  `);
  console.log('✓ OrderItems sincronizados con commission_rate de Products');

  const [[{ total }]] = await sequelize.query(`SELECT COUNT(*) as total FROM "Products"`);
  console.log(`\n  Productos en DB: ${total} (todos con commission_rate = 0.05 por defecto)`);
  console.log('  Ahora puedes editar cada producto en el panel para ajustar su comisión.\n');

  await sequelize.close();
  process.exit(0);
}

migrate().catch(err => { console.error('ERROR:', err.message); process.exit(1); });






















