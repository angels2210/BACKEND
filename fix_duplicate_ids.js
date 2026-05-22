/**
 * Script para limpiar identificaciones duplicadas en tabla Clients
 * Corre UNA SOLA VEZ: node fix_duplicate_ids.js
 */
require('dotenv').config();
const sequelize = require('./config/database');

async function fix() {
  console.log('─────────────────────────────────────────');
  console.log('  LIMPIEZA: Identificaciones duplicadas');
  console.log('─────────────────────────────────────────\n');

  const [clients] = await sequelize.query('SELECT id, identification FROM "Clients"');
  console.log(`${clients.length} clientes encontrados\n`);

  let fixed = 0, deleted = 0, skipped = 0;

  for (const client of clients) {
    const raw = client.identification || '';
    // Detectar prefijos repetidos: VV, JJ, VVJ, VVVJ, etc.
    const match = raw.match(/^([VJGEPvjgep]+)(\d+.*)$/);
    if (!match) { skipped++; continue; }

    const prefixes = match[1];
    const numbers = match[2];

    // Si el prefijo tiene más de una letra, está corrupto
    if (prefixes.length <= 1) { skipped++; continue; }

    // La letra correcta es la última del prefijo
    const correctLetter = prefixes.slice(-1).toUpperCase();
    const cleanId = correctLetter + numbers;

    console.log(`  #${client.id}: "${raw}" → "${cleanId}"`);

    // Verificar si ya existe un cliente con la ID limpia
    const [existing] = await sequelize.query(
      `SELECT id FROM "Clients" WHERE identification = :cleanId AND id != :id`,
      { replacements: { cleanId, id: client.id } }
    );

    if (existing.length > 0) {
      // Ya existe un cliente correcto — eliminar el duplicado corrupto
      await sequelize.query(
        `UPDATE "Orders" SET "ClientId" = :goodId WHERE "ClientId" = :badId`,
        { replacements: { goodId: existing[0].id, badId: client.id } }
      );
      await sequelize.query(`DELETE FROM "Clients" WHERE id = :id`, { replacements: { id: client.id } });
      console.log(`    → Eliminado (ya existe #${existing[0].id})`);
      deleted++;
    } else {
      // Solo limpiar la identificación
      await sequelize.query(
        `UPDATE "Clients" SET identification = :cleanId WHERE id = :id`,
        { replacements: { cleanId, id: client.id } }
      );
      console.log(`    → Corregido a "${cleanId}"`);
      fixed++;
    }
  }

  console.log('\n─────────────────────────────────────────');
  console.log(`  Corregidos:  ${fixed}`);
  console.log(`  Eliminados:  ${deleted} (duplicados)`);
  console.log(`  Sin cambios: ${skipped}`);
  console.log('─────────────────────────────────────────\n');

  await sequelize.close();
  process.exit(0);
}

fix().catch(err => { console.error('ERROR:', err.message); process.exit(1); });
