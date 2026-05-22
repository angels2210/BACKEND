/**
 * SCRIPT DE MIGRACIÓN — correr UNA SOLA VEZ en producción
 * node migrate_clients.js
 */
require('dotenv').config();
const sequelize = require('./config/database');
const { Client } = require('./models');

const getTypeFromId = (id) => {
  if (!id) return 'natural';
  const p = id.charAt(0).toUpperCase();
  return (p === 'J' || p === 'G') ? 'juridica' : 'natural';
};

async function migrate() {
  console.log('─────────────────────────────────────────');
  console.log('  MIGRACIÓN: Orders → Clients');
  console.log('─────────────────────────────────────────\n');

  // 1. Verificar conexión y contar pedidos
  console.log('1. Verificando base de datos...');
  const [[{ total }]] = await sequelize.query('SELECT COUNT(*) as total FROM "Orders"');
  console.log(`   ✓ Pedidos en Orders: ${total}\n`);

  // 2. Verificar que ClientId existe
  console.log('2. Verificando columna ClientId...');
  const [cols] = await sequelize.query(`
    SELECT column_name FROM information_schema.columns 
    WHERE table_name = 'Orders' AND column_name = 'ClientId'
  `);
  if (cols.length === 0) {
    console.log('   → Agregando columna ClientId...');
    await sequelize.query('ALTER TABLE "Orders" ADD COLUMN "ClientId" INTEGER NULL');
    console.log('   ✓ Columna agregada\n');
  } else {
    console.log('   ✓ Columna ClientId ya existe\n');
  }

  // 3. Leer todas las órdenes
  console.log('3. Leyendo órdenes existentes...');
  const [rawOrders] = await sequelize.query(`
    SELECT id, customer_id_number, customer_id_type, customer_name, customer_phone,
           business_name, address, manager_name, "UserId", "createdAt"
    FROM "Orders"
    ORDER BY "createdAt" ASC
  `);
  console.log(`   → ${rawOrders.length} pedidos encontrados\n`);

  if (rawOrders.length === 0) {
    console.log('   ⚠ No hay pedidos — nada que migrar\n');
    await sequelize.close();
    return;
  }

  // Agrupar por identificación — el más reciente de cada cliente
  const clientMap = new Map();
  for (const o of rawOrders) {
    const key = o.customer_id_number;
    if (!key || key.trim() === '') continue;
    clientMap.set(key, o);
  }
  console.log(`   → ${clientMap.size} clientes únicos encontrados\n`);

  // 4. Crear Client por cada uno
  console.log('4. Creando registros en tabla Clients...');
  let created = 0, existing = 0, errors = 0;

  for (const [identification, order] of clientMap.entries()) {
    try {
      const [client, wasCreated] = await Client.findOrCreate({
        where: { identification },
        defaults: {
          identification,
          id_type: order.customer_id_type || identification.charAt(0) || 'V',
          business_name: order.business_name || order.customer_name || '',
          customer_name: order.customer_name || '',
          phone: order.customer_phone || '',
          address: order.address || '',
          manager_name: order.manager_name || '',
          type: getTypeFromId(identification),
          seller_id: order.UserId || null,
          active: true
        }
      });

      if (wasCreated) created++;
      else existing++;

      // Vincular todas las órdenes de este cliente
      await sequelize.query(
        `UPDATE "Orders" SET "ClientId" = :clientId WHERE customer_id_number = :identification`,
        { replacements: { clientId: client.id, identification } }
      );
    } catch (e) {
      console.error(`   ! Error con ${identification}:`, e.message);
      errors++;
    }
  }

  console.log(`   ✓ Creados:      ${created}`);
  console.log(`   ✓ Ya existían:  ${existing}`);
  if (errors > 0) console.log(`   ! Errores:      ${errors}`);
  console.log();

  // 5. Vincular con Users registrados (clientes web)
  console.log('5. Vinculando clientes web (Users con role=client)...');
  const [webUsers] = await sequelize.query(
    `SELECT id, name, email, phone, address, type, identification FROM "Users" WHERE role = 'client'`
  );
  let linked = 0;

  for (const user of webUsers) {
    if (!user.identification) continue;
    try {
      const [client, wasCreated] = await Client.findOrCreate({
        where: { identification: user.identification },
        defaults: {
          identification: user.identification,
          id_type: user.identification.charAt(0) || 'V',
          business_name: user.name || '',
          customer_name: user.name || '',
          phone: user.phone || '',
          address: user.address || '',
          email: user.email || '',
          type: user.type || getTypeFromId(user.identification),
          UserId: user.id,
          active: true
        }
      });
      if (!wasCreated && !client.UserId) {
        client.UserId = user.id;
        client.email = user.email || client.email;
        await client.save();
        linked++;
      } else if (wasCreated) {
        linked++;
      }
    } catch (e) {
      console.error(`   ! Error vinculando user ${user.id}:`, e.message);
    }
  }
  console.log(`   ✓ ${linked} clientes web vinculados\n`);

  // Resumen
  const [[{ totalClients }]] = await sequelize.query('SELECT COUNT(*) as "totalClients" FROM "Clients"');
  const [[{ linkedOrders }]] = await sequelize.query('SELECT COUNT(*) as "linkedOrders" FROM "Orders" WHERE "ClientId" IS NOT NULL');

  console.log('─────────────────────────────────────────');
  console.log('  MIGRACIÓN COMPLETADA');
  console.log(`  Total clientes en tabla: ${totalClients}`);
  console.log(`  Pedidos vinculados:      ${linkedOrders} / ${rawOrders.length}`);
  console.log('─────────────────────────────────────────\n');

  await sequelize.close();
  process.exit(0);
}

migrate().catch(err => {
  console.error('ERROR FATAL:', err.message);
  process.exit(1);
});
