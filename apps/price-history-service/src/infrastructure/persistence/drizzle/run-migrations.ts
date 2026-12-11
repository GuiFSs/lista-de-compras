import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';

/**
 * Chave do advisory lock que serializa as migrações deste serviço (ADR 0015,
 * D1). Por serviço: serviços diferentes não se bloqueiam entre si.
 */
const MIGRATION_LOCK_KEY = 910_310_001;

interface LegacyBaselineEntry {
  readonly tag: string;
  readonly when: number;
  readonly isApplied: (client: Client) => Promise<boolean>;
}

/**
 * Migrações legadas que podem já existir em bancos criados antes da tabela
 * `drizzle.__drizzle_migrations` (ex.: `drizzle-kit push`). Avaliadas em ordem
 * crescente só quando `__drizzle_migrations` está vazia.
 */
const LEGACY_BASELINE: readonly LegacyBaselineEntry[] = [
  {
    tag: '0000_milky_silver_fox',
    when: 1792173879356,
    isApplied: (client) => tableExists(client, 'purchase_items'),
  },
  {
    tag: '0001_purchase_item_position',
    when: 1794076020507,
    isApplied: (client) => columnExists(client, 'purchase_items', 'position'),
  },
];

export interface RunMigrationsOptions {
  /**
   * Schema do controle `__drizzle_migrations`. Produção usa o default do
   * Drizzle; os testes isolam o controle no próprio schema temporário.
   */
  migrationsSchema?: string;
}

/**
 * Aplica as migrações pendentes antes de o serviço aceitar tráfego. A conexão
 * dedicada segura o advisory lock até o fim: outra instância concorrente espera
 * e, quando entra, o banco já está atualizado. Qualquer erro propaga para o
 * `main`, que encerra o processo (D2, fail fast).
 */
export async function runMigrations(
  connectionString: string,
  migrationsFolder: string,
  options: RunMigrationsOptions = {},
): Promise<void> {
  const migrationsSchema = options.migrationsSchema ?? 'drizzle';
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await ensureLegacyBaseline(client, migrationsFolder, migrationsSchema);
    await migrate(drizzle(client), {
      migrationsFolder,
      migrationsSchema,
    });
  } finally {
    // Fechar a sessão libera o lock de sessão, mesmo se a migração falhou.
    await client.end();
  }
}

async function ensureLegacyBaseline(
  client: Client,
  migrationsFolder: string,
  migrationsSchema: string,
): Promise<void> {
  const schemaIdent = quoteIdentifier(migrationsSchema);
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${schemaIdent}`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schemaIdent}."__drizzle_migrations" (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `);

  const countResult = await client.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM ${schemaIdent}."__drizzle_migrations"`,
  );
  if (Number(countResult.rows[0]?.count ?? 0) > 0) {
    return;
  }

  for (const entry of LEGACY_BASELINE) {
    const sqlPath = join(migrationsFolder, `${entry.tag}.sql`);
    if (!existsSync(sqlPath) || !(await entry.isApplied(client))) {
      break;
    }
    const hash = createHash('sha256')
      .update(readFileSync(sqlPath, 'utf8'))
      .digest('hex');
    await client.query(
      `INSERT INTO ${schemaIdent}."__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)`,
      [hash, entry.when],
    );
  }
}

async function tableExists(client: Client, table: string): Promise<boolean> {
  const result = await client.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.tables
       WHERE table_schema = current_schema() AND table_name = $1
     ) AS exists`,
    [table],
  );
  return result.rows[0]?.exists === true;
}

async function columnExists(
  client: Client,
  table: string,
  column: string,
): Promise<boolean> {
  const result = await client.query<{ exists: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2
     ) AS exists`,
    [table, column],
  );
  return result.rows[0]?.exists === true;
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}
