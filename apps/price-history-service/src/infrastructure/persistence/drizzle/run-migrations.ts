import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';

/**
 * Chave do advisory lock que serializa as migrações deste serviço (ADR 0015,
 * D1). Por serviço: serviços diferentes não se bloqueiam entre si.
 */
const MIGRATION_LOCK_KEY = 910_310_001;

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
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await migrate(drizzle(client), {
      migrationsFolder,
      migrationsSchema: options.migrationsSchema ?? 'drizzle',
    });
  } finally {
    // Fechar a sessão libera o lock de sessão, mesmo se a migração falhou.
    await client.end();
  }
}
