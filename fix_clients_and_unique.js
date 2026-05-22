/**
 * Limpia duplicados y agrega constraint UNIQUE a identification
 * Correr UNA VEZ: node fix_clients_and_unique.js
 */
require('dotenv').config();
const sequelize = require('./config/database');

async function fix() {
  console.log('──────────────────────────────────────────');
  console.log('  LIMPIEZA DE CLIENTES DUPLICADOS');
  console.log('──────────────────────────────────────────\n');

  // 1. Ver todos los clientes
  const [clients] = await sequelize.query('SELECT id, identification FROM "Clients" ORDER BY id ASC');
  console.log(`Total clientes: ${clients.length}\n`);

  // 2. Limpiar IDs con prefijos repetidos (VV, JJ, VVJ, etc.)
  let fixed = 0, deleted = 0;
  for (const c of clients) {
    const raw = c.identification || '';
    const match = raw.match(/^([VJGEPvjgep]+)(\d+.*)$/);
    if (!match || match[1].length <= 1) continue;

    const cleanId = match[1].slice(-1).toUpperCase() + match[2];
    console.log(`  #${c.id}: "${raw}" → "${cleanId}"`);

    const [existing] = await sequelize.query(
      `SELECT id FROM "Clients" WHERE identification = :cleanId AND id != :id`,
      { replacements: { cleanId, id: c.id } }
    );

    if (existing.length > 0) {
      // Reasignar pedidos al cliente correcto y eliminar duplicado
      await sequelize.query(`UPDATE "Orders" SET "ClientId" = :goodId WHERE "ClientId" = :badId`,
        { replacements: { goodId: existing[0].id, badId: c.id } });
      await sequelize.query(`DELETE FROM "Clients" WHERE id = :id`, { replacements: { id: c.id } });
      console.log(`    → Eliminado (ya existe #${existing[0].id})`);
      deleted++;
    } else {
      await sequelize.query(`UPDATE "Clients" SET identification = :cleanId WHERE id = :id`,
        { replacements: { cleanId, id: c.id } });
      console.log(`    → Corregido`);
      fixed++;
    }
  }

  // 3. Eliminar duplicados exactos (mismo identification, quedarse con el menor ID)
  console.log('\n  Buscando duplicados exactos...');
  const [dupes] = await sequelize.query(`
    SELECT identification, COUNT(*) as cnt, MIN(id) as keep_id, array_agg(id ORDER BY id) as all_ids
    FROM "Clients"
    GROUP BY identification
    HAVING COUNT(*) > 1
  `);

  for (const d of dupes) {
    const toDelete = d.all_ids.filter((id) => id !== d.keep_id);
    console.log(`  Duplicado "${d.identification}": conservar #${d.keep_id}, eliminar ${toDelete}`);
    for (const delId of toDelete) {
      await sequelize.query(`UPDATE "Orders" SET "ClientId" = :keepId WHERE "ClientId" = :delId`,
        { replacements: { keepId: d.keep_id, delId } });
      await sequelize.query(`DELETE FROM "Clients" WHERE id = :id`, { replacements: { id: delId } });
      deleted++;
    }
  }

  // 4. Agregar constraint UNIQUE si no existe
  console.log('\n  Agregando constraint UNIQUE en identification...');
  try {
    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS clients_identification_unique 
      ON "Clients" (identification)
    `);
    console.log('  ✓ Constraint UNIQUE aplicada');
  } catch (e) {
    console.log('  ! No se pudo aplicar UNIQUE:', e.message);
  }

  console.log('\n──────────────────────────────────────────');
  console.log(`  Corregidos:  ${fixed}`);
  console.log(`  Eliminados:  ${deleted}`);
  console.log('──────────────────────────────────────────\n');

  await sequelize.close();
  process.exit(0);
}

fix().catch(err => { console.error('ERROR:', err.message); process.exit(1); });
