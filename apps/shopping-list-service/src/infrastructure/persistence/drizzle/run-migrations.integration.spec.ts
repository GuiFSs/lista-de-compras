// Testes de integração das migrações no startup (ADR 0015) contra Postgres REAL.
//
// Pré-requisito: `npm run docker:up`. Cada caso cria um schema temporário e
// aponta o `search_path` e o controle `__drizzle_migrations` para ele. Assim não
// tocamos no banco de DEV com dados nem no controle de migrações real.
import { mkdtempSync, copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runMigrations } from './run-migrations';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const MIGRATIONS_DIR = resolve(__dirname, 'migrations');
const BASE_URL = process.env['DATABASE_URL'] ?? '';
/** Tabela criada pela segunda migração: prova que o startup aplicou a pendente. */
const PENDING_TABLE = 'outbox_messages';

interface Journal {
  entries: Array<{ idx: number; tag: string; when: number }>;
}

let schema = '';
let urlForSchema = '';
const tempDirs: string[] = [];

function urlWithSchema(name: string): string {
  // `options` do libpq: o search_path vale para toda conexão deste teste.
  const separator = BASE_URL.includes('?') ? '&' : '?';
  return `${BASE_URL}${separator}options=${encodeURIComponent(`-c search_path=${name}`)}`;
}

/** Pasta de migrações só com as primeiras `count` entradas do journal (simula banco antigo). */
function folderWithFirst(count: number): string {
  const dir = mkdtempSync(join(tmpdir(), 'sl-migrations-'));
  tempDirs.push(dir);
  mkdirSync(join(dir, 'meta'));
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_DIR, 'meta', '_journal.json'), 'utf8'),
  ) as Journal;
  const kept = journal.entries.slice(0, count);
  writeFileSync(
    join(dir, 'meta', '_journal.json'),
    JSON.stringify({ ...journal, entries: kept }),
  );
  for (const entry of kept) {
    copyFileSync(join(MIGRATIONS_DIR, `${entry.tag}.sql`), join(dir, `${entry.tag}.sql`));
  }
  return dir;
}

/** Pasta com um único arquivo SQL inválido, para provar a falha. */
function folderWithBrokenSql(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sl-migrations-bad-'));
  tempDirs.push(dir);
  mkdirSync(join(dir, 'meta'));
  writeFileSync(
    join(dir, 'meta', '_journal.json'),
    JSON.stringify({
      version: '7',
      dialect: 'postgresql',
      entries: [{ idx: 0, version: '7', when: 1, tag: '0000_broken', breakpoints: true }],
    }),
  );
  writeFileSync(join(dir, '0000_broken.sql'), 'CREATE TABLE broken (;');
  return dir;
}

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: BASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function tableExists(table: string): Promise<boolean> {
  return withClient(async (client) => {
    const result = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.tables
         WHERE table_schema = $1 AND table_name = $2
       ) AS exists`,
      [schema, table],
    );
    return result.rows[0]?.exists === true;
  });
}

async function appliedMigrationCount(): Promise<number> {
  return withClient(async (client) => {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "${schema}"."__drizzle_migrations"`,
    );
    return Number(result.rows[0]?.count ?? 0);
  });
}

describe('runMigrations (Postgres real)', () => {
  beforeEach(async () => {
    schema = `mig_test_${randomUUID().replaceAll('-', '')}`;
    urlForSchema = urlWithSchema(schema);
    await withClient((client) => client.query(`CREATE SCHEMA "${schema}"`));
  });

  afterEach(async () => {
    await withClient((client) => client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`));
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // AC-01: banco em schema anterior ganha a migração pendente antes de o serviço seguir.
  it('aplica a migração pendente (outbox) em banco com schema anterior', async () => {
    await runMigrations(urlForSchema, folderWithFirst(1), { migrationsSchema: schema });
    expect(await tableExists(PENDING_TABLE)).toBe(false);

    await runMigrations(urlForSchema, MIGRATIONS_DIR, { migrationsSchema: schema });

    expect(await tableExists(PENDING_TABLE)).toBe(true);
  });

  // AC-02: segunda subida com banco já atualizado não reaplica nem falha.
  it('não reaplica migrações quando o banco já está atualizado', async () => {
    await runMigrations(urlForSchema, MIGRATIONS_DIR, { migrationsSchema: schema });
    const before = await appliedMigrationCount();

    await expect(
      runMigrations(urlForSchema, MIGRATIONS_DIR, { migrationsSchema: schema }),
    ).resolves.toBeUndefined();

    expect(await appliedMigrationCount()).toBe(before);
  });

  // AC-03 (D2): migração com erro rejeita e não registra nada no controle.
  it('rejeita quando uma migração falha e não registra a migração quebrada', async () => {
    await expect(
      runMigrations(urlForSchema, folderWithBrokenSql(), { migrationsSchema: schema }),
    ).rejects.toThrow();

    expect(await appliedMigrationCount()).toBe(0);
  });

  // AC-04 (D1): duas instâncias concorrentes aplicam cada migração uma única vez.
  it('aplica as migrações uma única vez quando duas instâncias rodam juntas', async () => {
    await Promise.all([
      runMigrations(urlForSchema, MIGRATIONS_DIR, { migrationsSchema: schema }),
      runMigrations(urlForSchema, MIGRATIONS_DIR, { migrationsSchema: schema }),
    ]);

    expect(await appliedMigrationCount()).toBe(2);
    expect(await tableExists(PENDING_TABLE)).toBe(true);
  });

  // Banco legado (produção): 0000 e 0001 já existem sem __drizzle_migrations.
  it('faz baseline em banco legado sem __drizzle_migrations e não falha', async () => {
    const sql0 = readFileSync(
      join(MIGRATIONS_DIR, '0000_superb_red_shift.sql'),
      'utf8',
    ).replaceAll('--> statement-breakpoint', '');
    const sql1 = readFileSync(
      join(MIGRATIONS_DIR, '0001_youthful_texas_twister.sql'),
      'utf8',
    ).replaceAll('--> statement-breakpoint', '');
    const client = new Client({ connectionString: urlForSchema });
    await client.connect();
    try {
      await client.query(sql0);
      await client.query(sql1);
    } finally {
      await client.end();
    }

    await expect(
      runMigrations(urlForSchema, MIGRATIONS_DIR, { migrationsSchema: schema }),
    ).resolves.toBeUndefined();

    expect(await appliedMigrationCount()).toBe(2);
  });
});
