/**
 * MIGRACIÓN 001: Convertir a multi-tenancy
 *
 * INSTRUCCIONES:
 *   1. Hacer backup PRIMERO: pg_dump allprosum > backup_premigration.sql
 *   2. Ejecutar: node migrations/001_add_tenant_id.js
 *   3. Verificar que todos los registros tienen tenant_id = 1
 *   4. Deployar el nuevo código del backend
 *
 * Esta migración:
 *   - Crea tablas Plans, Tenants, Subscriptions, SuperAdmins, Announcements, SupportTickets
 *   - Agrega tenant_id a todas las tablas existentes
 *   - Backfilla todos los registros con tenant_id = 1 (Allprosum 33 C.A)
 *   - Corrige restricciones UNIQUE a versiones compuestas con tenant_id
 */

require("dotenv").config();
const { Sequelize, QueryTypes } = require("sequelize");
const bcrypt = require("bcryptjs");

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    dialect: "postgres",
    logging: (msg) => console.log("[SQL]", msg)
  }
);

async function run() {
  console.log("\n====================================");
  console.log(" MIGRACIÓN 001 — Multi-Tenancy SaaS");
  console.log("====================================\n");

  const t = await sequelize.transaction();

  try {
    // ─── 1. Crear tabla Plans ─────────────────────────────────────────────────
    console.log("→ Creando tabla Plans...");
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS "Plans" (
        "id"               SERIAL PRIMARY KEY,
        "name"             VARCHAR(100) NOT NULL,
        "slug"             VARCHAR(50)  NOT NULL UNIQUE,
        "price_usd"        FLOAT        NOT NULL DEFAULT 0,
        "max_users"        INTEGER,
        "max_orders_month" INTEGER,
        "features"         JSONB        NOT NULL DEFAULT '{}',
        "is_active"        BOOLEAN      NOT NULL DEFAULT TRUE,
        "createdAt"        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        "updatedAt"        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      );
    `, { transaction: t });

    // Sembrar los 3 planes
    await sequelize.query(`
      INSERT INTO "Plans" ("name","slug","price_usd","max_users","max_orders_month","features","is_active","createdAt","updatedAt")
      VALUES
        ('Básico',      'basico',      15, 2,    100,  '{"ai_chat":false,"reports":false,"whatsapp":false,"route_planning":false,"scheduled_reports":false}', true, NOW(), NOW()),
        ('Pro',         'pro',         35, 5,    500,  '{"ai_chat":true,"reports":true,"whatsapp":true,"route_planning":false,"scheduled_reports":false}',  true, NOW(), NOW()),
        ('Empresarial', 'empresarial', 75, NULL, NULL, '{"ai_chat":true,"reports":true,"whatsapp":true,"route_planning":true,"scheduled_reports":true}',    true, NOW(), NOW())
      ON CONFLICT (slug) DO NOTHING;
    `, { transaction: t });
    console.log("  ✓ Plans creados (Básico $15, Pro $35, Empresarial $75)");

    // ─── 2. Crear tabla Tenants ───────────────────────────────────────────────
    console.log("→ Creando tabla Tenants...");
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS "Tenants" (
        "id"                   SERIAL PRIMARY KEY,
        "name"                 VARCHAR(200) NOT NULL,
        "slug"                 VARCHAR(50)  NOT NULL UNIQUE,
        "rif"                  VARCHAR(50),
        "email"                VARCHAR(200) NOT NULL,
        "phone"                VARCHAR(50),
        "address"              TEXT,
        "city"                 VARCHAR(100),
        "status"               VARCHAR(20)  NOT NULL DEFAULT 'active'
                               CHECK (status IN ('trial','active','suspended','cancelled')),
        "plan_id"              INTEGER REFERENCES "Plans"(id),
        "trial_ends_at"        TIMESTAMPTZ,
        "logo_url"             TEXT,
        "primary_color"        VARCHAR(20) DEFAULT '#0F158F',
        "accent_color"         VARCHAR(20) DEFAULT '#6366f1',
        "company_display_name" VARCHAR(200),
        "notes"                TEXT,
        "createdAt"            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt"            TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `, { transaction: t });

    // Insertar Allprosum 33 C.A como Tenant #1 (activo en plan Empresarial)
    const [planRows] = await sequelize.query(
      `SELECT id FROM "Plans" WHERE slug = 'empresarial' LIMIT 1`,
      { transaction: t }
    );
    const empresarialPlanId = planRows[0]?.id || 3;

    await sequelize.query(`
      INSERT INTO "Tenants" ("name","slug","rif","email","status","plan_id","company_display_name","primary_color","accent_color","createdAt","updatedAt")
      VALUES ('Allprosum 33 C.A','allprosum','J-507568458','keibertortolero2027@gmail.com','active',$1,'ALLPROSUM 33 C.A','#0F158F','#6366f1',NOW(),NOW())
      ON CONFLICT (slug) DO NOTHING;
    `, { bind: [empresarialPlanId], transaction: t });
    console.log("  ✓ Tenant #1 = Allprosum 33 C.A creado (plan Empresarial)");

    // ─── 3. Crear tabla Subscriptions ─────────────────────────────────────────
    console.log("→ Creando tabla Subscriptions...");
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS "Subscriptions" (
        "id"                   SERIAL PRIMARY KEY,
        "tenant_id"            INTEGER NOT NULL REFERENCES "Tenants"(id),
        "plan_id"              INTEGER NOT NULL REFERENCES "Plans"(id),
        "status"               VARCHAR(20) NOT NULL DEFAULT 'active'
                               CHECK (status IN ('trialing','active','past_due','cancelled')),
        "current_period_start" TIMESTAMPTZ,
        "current_period_end"   TIMESTAMPTZ,
        "amount_usd"           FLOAT,
        "payment_method"       VARCHAR(20)
                               CHECK (payment_method IN ('zelle','usdt','bank_transfer','binance','cash')),
        "payment_reference"    VARCHAR(200),
        "paid_at"              TIMESTAMPTZ,
        "notes"                TEXT,
        "createdAt"            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt"            TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `, { transaction: t });
    console.log("  ✓ Subscriptions creada");

    // ─── 4. Crear tabla SuperAdmins ───────────────────────────────────────────
    console.log("→ Creando tabla SuperAdmins...");
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS "SuperAdmins" (
        "id"        SERIAL PRIMARY KEY,
        "email"     VARCHAR(200) NOT NULL UNIQUE,
        "password"  VARCHAR(200) NOT NULL,
        "name"      VARCHAR(200) NOT NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `, { transaction: t });

    // Crear super admin inicial
    const superAdminEmail = process.env.SUPERADMIN_EMAIL || "keibertortolero2027@gmail.com";
    const superAdminPass  = process.env.SUPERADMIN_PASSWORD || "Admin@SaaS2026!";
    const hash = await bcrypt.hash(superAdminPass, 10);
    await sequelize.query(`
      INSERT INTO "SuperAdmins" ("email","password","name","createdAt","updatedAt")
      VALUES ($1, $2, 'Angel (Owner)', NOW(), NOW())
      ON CONFLICT (email) DO NOTHING;
    `, { bind: [superAdminEmail, hash], transaction: t });
    console.log(`  ✓ SuperAdmin creado: ${superAdminEmail}`);

    // ─── 5. Crear tabla Announcements ─────────────────────────────────────────
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS "Announcements" (
        "id"         SERIAL PRIMARY KEY,
        "title"      VARCHAR(200) NOT NULL,
        "body"       TEXT NOT NULL,
        "target"     VARCHAR(20) NOT NULL DEFAULT 'all' CHECK (target IN ('all','specific')),
        "tenant_id"  INTEGER,
        "is_read_by" JSONB NOT NULL DEFAULT '{}',
        "expires_at" TIMESTAMPTZ,
        "createdAt"  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt"  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `, { transaction: t });
    console.log("  ✓ Announcements creada");

    // ─── 6. Crear tabla SupportTickets ────────────────────────────────────────
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS "SupportTickets" (
        "id"        SERIAL PRIMARY KEY,
        "tenant_id" INTEGER NOT NULL REFERENCES "Tenants"(id),
        "subject"   VARCHAR(300) NOT NULL,
        "body"      TEXT NOT NULL,
        "status"    VARCHAR(20) NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open','in_progress','resolved','closed')),
        "priority"  VARCHAR(10) NOT NULL DEFAULT 'medium'
                    CHECK (priority IN ('low','medium','high')),
        "messages"  JSONB NOT NULL DEFAULT '[]',
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `, { transaction: t });
    console.log("  ✓ SupportTickets creada");

    // ─── 7. Agregar tenant_id a cada tabla existente ──────────────────────────
    const tables = ["Users", "Products", "Categories", "Orders", "OrderItems", "Clients", "Settings", "AuditLogs", "Messages"];

    for (const table of tables) {
      const [cols] = await sequelize.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name = 'tenant_id'`,
        { bind: [table], transaction: t }
      );
      if (cols.length === 0) {
        await sequelize.query(
          `ALTER TABLE "${table}" ADD COLUMN "tenant_id" INTEGER REFERENCES "Tenants"(id)`,
          { transaction: t }
        );
        console.log(`  → ${table}: columna tenant_id agregada`);
      } else {
        console.log(`  → ${table}: tenant_id ya existe, saltando`);
      }
    }

    // ─── 8. Backfill — todos los registros existentes = Tenant #1 ─────────────
    const [tenantRows] = await sequelize.query(
      `SELECT id FROM "Tenants" WHERE slug = 'allprosum' LIMIT 1`,
      { transaction: t }
    );
    const tenant1Id = tenantRows[0]?.id || 1;

    for (const table of tables) {
      const [updated] = await sequelize.query(
        `UPDATE "${table}" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL`,
        { bind: [tenant1Id], transaction: t }
      );
      console.log(`  ✓ ${table}: backfill completado`);
    }

    // ─── 9. Hacer tenant_id NOT NULL en todas las tablas ─────────────────────
    for (const table of tables) {
      await sequelize.query(
        `ALTER TABLE "${table}" ALTER COLUMN "tenant_id" SET NOT NULL`,
        { transaction: t }
      );
    }
    console.log("  ✓ tenant_id marcado NOT NULL en todas las tablas");

    // ─── 10. Corregir restricción UNIQUE de Clients.identification ────────────
    // Eliminar la restricción única global y crear compuesta
    await sequelize.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'Clients_identification_key'
        ) THEN
          ALTER TABLE "Clients" DROP CONSTRAINT "Clients_identification_key";
        END IF;
      END $$;
    `, { transaction: t });
    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'clients_identification_tenant_unique'
        ) THEN
          ALTER TABLE "Clients" ADD CONSTRAINT "clients_identification_tenant_unique"
          UNIQUE ("identification", "tenant_id");
        END IF;
      END $$;
    `, { transaction: t });
    console.log("  ✓ Clients: identificación ahora única por (identification, tenant_id)");

    // ─── 11. Corregir restricción UNIQUE de Settings.key ─────────────────────
    await sequelize.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'Settings_key_key'
        ) THEN
          ALTER TABLE "Settings" DROP CONSTRAINT "Settings_key_key";
        END IF;
      END $$;
    `, { transaction: t });
    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'settings_key_tenant_unique'
        ) THEN
          ALTER TABLE "Settings" ADD CONSTRAINT "settings_key_tenant_unique"
          UNIQUE ("key", "tenant_id");
        END IF;
      END $$;
    `, { transaction: t });
    console.log("  ✓ Settings: key ahora única por (key, tenant_id)");

    // ─── 12. Crear índices de rendimiento ─────────────────────────────────────
    const indexes = [
      { table: "Users",      col: "tenant_id" },
      { table: "Products",   col: "tenant_id" },
      { table: "Orders",     col: "tenant_id" },
      { table: "Clients",    col: "tenant_id" },
      { table: "Settings",   col: "tenant_id" },
      { table: "AuditLogs",  col: "tenant_id" },
      { table: "OrderItems", col: "tenant_id" },
      { table: "Messages",   col: "tenant_id" },
    ];

    for (const { table, col } of indexes) {
      const idxName = `idx_${table.toLowerCase()}_${col}`;
      await sequelize.query(`
        CREATE INDEX IF NOT EXISTS "${idxName}" ON "${table}" ("${col}");
      `, { transaction: t });
    }
    console.log("  ✓ Índices de rendimiento creados");

    await t.commit();
    console.log("\n====================================");
    console.log(" MIGRACIÓN COMPLETADA EXITOSAMENTE");
    console.log("====================================\n");
    console.log(`Tenant #1: Allprosum 33 C.A (ID: ${tenant1Id})`);
    console.log(`SuperAdmin: ${superAdminEmail}`);
    console.log(`\nNow deploy the updated backend code.\n`);

  } catch (err) {
    await t.rollback();
    console.error("\n[ERROR] Migración falló — rollback aplicado");
    console.error(err.message);
    process.exit(1);
  } finally {
    await sequelize.close();
  }
}

run();
