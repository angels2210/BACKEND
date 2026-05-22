/**
 * Script de diagnóstico — corre con: node check_db.js
 * Te muestra los nombres exactos de las tablas en tu base de datos
 */
require('dotenv').config();
const sequelize = require('./config/database');

async function check() {
  console.log('─── Tablas en la base de datos ───────────');
  const [tables] = await sequelize.query(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public'
    ORDER BY table_name
  `);
  tables.forEach(t => console.log(' •', t.table_name));

  console.log('\n─── Columnas de la tabla de pedidos ──────');
  // Buscar la tabla que tenga customer_name
  for (const t of tables) {
    const [cols] = await sequelize.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = '${t.table_name}' AND column_name = 'customer_name'
    `);
    if (cols.length > 0) {
      console.log(`\n ✓ Tabla con pedidos: "${t.table_name}"`);
      const [allCols] = await sequelize.query(`
        SELECT column_name FROM information_schema.columns 
        WHERE table_name = '${t.table_name}' ORDER BY ordinal_position
      `);
      allCols.forEach(c => console.log('   -', c.column_name));
    }
  }

  await sequelize.close();
}

check().catch(err => { console.error('Error:', err.message); process.exit(1); });
