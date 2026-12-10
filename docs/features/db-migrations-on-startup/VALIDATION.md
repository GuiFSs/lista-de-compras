# Validação — Migrações do banco no startup dos serviços com banco

**Spec:** `docs/features/db-migrations-on-startup/SPEC.md`
**Plano:** `docs/features/db-migrations-on-startup/PLAN.md`
**Data:** 2026-12-10
**Resultado:** **Aprovada** — validação independente concluída pelo `feature-validator` em 2026-12-10 (AC-01 a AC-09 aprovados; pendências listadas abaixo são pré-existentes ou operacionais de deploy e não bloqueiam o aceite).
**Superfície de UI (do plano):** não (ADR 0008 não se aplica).

## Evidências por critério

| AC | Estado | Evidência automatizada | Evidência contrato/ops | Observação |
| --- | --- | --- | --- | --- |
| AC-01 | Aprovado | Reexecução independente de `run-migrations.integration.spec.ts` nos 3 serviços (4/4 cada contra Postgres real): todos aplicam migração pendente a partir de schema anterior. `main.ts` chama `runMigrations` antes de `app.listen` nos 3 serviços; `webpack.config.js` copia `migrations/` para `dist/apps/<serviço>/migrations` (confirmado após build limpo). | Smoke do `dist/` do price-history (T-02) com banco vazio (`purchase_items.position` criada, porta aberta) e `render.yaml` usando `node dist/apps/<serviço>/main.js`. | `configureApp` não chama `app.init()`, então consumidores AMQP/poller só sobem em `app.listen`, após a migração. |
| AC-02 | Aprovado | Reexecução independente de `run-migrations.integration.spec.ts` nos 3 serviços: caso "não reaplica migrações quando o banco já está atualizado" verde (contagem em `__drizzle_migrations` inalterada). | — | |
| AC-03 | Aprovado | Reexecução independente de `run-migrations.integration.spec.ts` nos 3 serviços: caso "rejeita quando uma migração falha e não registra a migração quebrada" verde. `main.ts` nos 3 serviços encerra com `process.exit(1)` no `.catch` do `bootstrap()` antes de `app.listen`. | Smoke de processo (T-02) com credencial inválida → exit 1 e porta fechada. | |
| AC-04 | Aprovado | Reexecução independente de `run-migrations.integration.spec.ts` nos 3 serviços: caso concorrente (`Promise.all`) aplica cada migração uma única vez (contagem 2, 2 e 1). Chaves de `pg_advisory_lock` distintas por serviço (`910_310_001`, `910_320_001`, `910_330_001`), lock liberado no `finally` via `client.end()`. | — | |
| AC-05 | Aprovado | Reexecução independente dos 3 `dist/apps/<serviço>/main.js` em `/tmp` com `env -i`: todos encerram com `EXIT_CODE=1` e `TypeError: Configuration key "<PRICE_HISTORY_DATABASE_URL|DATABASE_URL|AUTH_DATABASE_URL>" does not exist`. | — | Comportamento fail-fast de `ConfigService.getOrThrow` preservado nos 3 serviços. |
| AC-06 | Aprovado | `npx nx run-many -t lint -p price-history-service shopping-list-service auth-service --skip-nx-cache` verde; `git diff master -- 'apps/**/src/**'` sem nenhum `any`; `npx nx run-many -t lint test --skip-nx-cache` (9 projetos) verde (T-06); `auth.controller.spec.ts` 17/17 verde em 113ms; typecheck verde em `price-history-service` e `auth-service`. | — | 8 erros de typecheck em `shopping-list-service` são pré-existentes no `master` (arquivos não tocados) e não bloqueiam AC-06; flake isolado do rate limit em `auth.controller.spec.ts` sob carga paralela também não bloqueia (ver Pendências). |
| AC-07 | Aprovado | `git diff master -- render.yaml .env.example` vazio; revisão do diff confirma ausência de credenciais ou segredos versionados. | — | |
| AC-08 | Aprovado | Revisão de `README.md` (seção "Migrações e deploy") confirma explicação de migração no startup, `pg_advisory_lock`, fail-fast (`Falha ao iniciar o <serviço>` nos logs do Render), conferência pós-deploy e convivência com `db:migrate`. | ADR 0015 e lição `docs/lessons/2026-12-10-migracao-no-startup.md` versionados. | |
| AC-09 | Aprovado | `apps/auth-service/project.json` mantém os targets `db:migrate` e `seed` (`dependsOn: ["db:migrate"]`); reexecução independente de `npx nx run auth-service:db:migrate --skip-nx-cache` retornou exit 0 (`migrations applied successfully!`). | — | |

## Checklist de documentação

- [x] Contratos HTTP/eventos coerentes com a implementação (nenhum mudou).
- [x] ADR 0015 versionada.
- [x] README atualizado (seção de migrações e deploy).
- [x] `.env.example` sem mudança (nenhuma variável nova).
- [x] Lição em `docs/lessons/2026-12-10-migracao-no-startup.md`.
- [x] `STATUS.md` final atualizado com parecer do `feature-validator` e próxima ação (push/PR com aprovação explícita).

## Checklist de design

N/A (sem superfície de UI).

## Verificações transversais

- [x] Contratos refletem a implementação.
- [x] ADR necessária versionada.
- [x] Testes planejados executados e revalidados de forma independente; resultados abaixo.
- [x] N/A `npx nx e2e web-e2e` (sem UI).
- [x] Sem segredo ou credencial versionada (nenhum valor real nos arquivos novos; testes usam URLs locais padrão via `process.env`).
- [x] Fronteiras hexagonais e ownership de dados preservados (helper em `infrastructure/persistence/drizzle/`, cada serviço migra apenas o próprio banco).

## Pendências (não bloqueantes para aprovação)

- **Typecheck do `shopping-list-service` com 8 erros pré-existentes** em `src/infrastructure/messaging/outbox-publisher.spec.ts` (1) e `src/infrastructure/messaging/rabbitmq-event-publisher.spec.ts` (7). Confirmado que nenhum desses arquivos foi tocado nesta branch (`git diff master --stat`) e que os erros já existiam no `master`; os arquivos novos/editados da feature não possuem erros de tipo. Não bloqueia AC-06 (`npm run lint`, `npm test` e zero `any` estão cumpridos). Ação: corrigir em tarefa separada.
- **Teste de rate limit em `auth.controller.spec.ts` sensível a carga paralela:** estourou o timeout de 5s uma única vez durante `nx run-many` com 9 projetos em paralelo (bcrypt custo 12), mas passou nas 2 corridas seguintes de T-06 e em 113ms (17/17) na validação independente. Arquivo não tocado pela feature; não bloqueia AC-06. Ação: avaliar timeout explícito nesse teste em tarefa separada.
- **Backup de produção (operacional — R-1):** recomendado antes do deploy, pois a primeira subida do `price-history-service` aplica a migração `0001` (backfill de `position`) sobre dados reais.
- **Push, PR, merge e deploy:** aguardam aprovações explícitas e separadas do usuário. Após o deploy, conferir nos logs do Render ausência de `Falha ao iniciar o <serviço>` e resposta 200 na aba Menor preço.

## Comandos executados

### Coleta inicial (T-01 a T-06)

```text
# T-02 — build e execução do dist (banco vazio criado para o smoke)
npx nx build price-history-service --skip-nx-cache
  -> dist/apps/price-history-service/migrations/ presente (2 arquivos SQL + meta)
node dist/apps/price-history-service/main.js   (PRICE_HISTORY_DATABASE_URL -> banco vazio)
  -> log "Application is running on: http://0.0.0.0:3902/api"
  -> GET /api/price-history/lowest-prices sem token: 401 (rota ativa)
  -> banco: position existe = true; migrações registradas = 2
node dist/apps/price-history-service/main.js   (credencial errada)
  -> exit=1; log "Falha ao iniciar o price-history-service"; porta fechada

# T-06 — regressão do monorepo
npx nx run-many -t lint test --skip-nx-cache
  -> 1ª rodada: 1 falha por timeout em auth.controller.spec.ts (rate limit, flake)
  -> 2ª rodada: Successfully ran targets lint, test for 9 projects
```

### Revalidação independente (`feature-validator`, 2026-12-10)

```text
# Integração nos 3 serviços (Postgres real, env limpo)
env -i HOME="$HOME" PATH="$PATH" npx vitest run --config apps/price-history-service/vitest.config.mts apps/price-history-service/src/infrastructure/persistence/drizzle/run-migrations.integration.spec.ts
  -> 1 passed (4 tests)
env -i HOME="$HOME" PATH="$PATH" npx vitest run --config apps/shopping-list-service/vitest.config.mts apps/shopping-list-service/src/infrastructure/persistence/drizzle/run-migrations.integration.spec.ts
  -> 1 passed (4 tests)
env -i HOME="$HOME" PATH="$PATH" npx vitest run --config apps/auth-service/vitest.config.mts apps/auth-service/src/infrastructure/persistence/drizzle/run-migrations.integration.spec.ts
  -> 1 passed (4 tests)

# Lint, build e artefatos migrations/ nos 3 serviços
npx nx run-many -t lint -p price-history-service shopping-list-service auth-service --skip-nx-cache
  -> Successfully ran target lint for 3 projects
npx nx run-many -t build -p price-history-service shopping-list-service auth-service --skip-nx-cache
  -> Successfully ran target build for 3 projects; dist/apps/<serviço>/migrations presente nos 3

# Typecheck
npx nx run-many -t typecheck -p price-history-service auth-service --skip-nx-cache
  -> Successfully ran target typecheck for 2 projects
npx nx run shopping-list-service:typecheck --skip-nx-cache
  -> FALHA apenas nos 8 erros pré-existentes em outbox-publisher.spec.ts (1) e rabbitmq-event-publisher.spec.ts (7)

# AC-05 — startup sem variável de URL nos 3 serviços
(cd /tmp && env -i HOME="$HOME" PATH="$PATH" node .../dist/apps/price-history-service/main.js)
  -> TypeError: Configuration key "PRICE_HISTORY_DATABASE_URL" does not exist; EXIT_CODE=1
(cd /tmp && env -i HOME="$HOME" PATH="$PATH" node .../dist/apps/shopping-list-service/main.js)
  -> TypeError: Configuration key "DATABASE_URL" does not exist; EXIT_CODE=1
(cd /tmp && env -i HOME="$HOME" PATH="$PATH" node .../dist/apps/auth-service/main.js)
  -> TypeError: Configuration key "AUTH_DATABASE_URL" does not exist; EXIT_CODE=1

# AC-06 (auth rate limit) e AC-09 (auth db:migrate)
env -i HOME="$HOME" PATH="$PATH" npx vitest run --config apps/auth-service/vitest.config.mts apps/auth-service/src/app/auth.controller.spec.ts
  -> 1 passed (17 tests, 113ms)
npx nx run auth-service:db:migrate --skip-nx-cache
  -> migrations applied successfully! (exit 0)

# AC-06 (zero any) e AC-07 (segredos/render/.env.example)
git diff master -- 'apps/**/src/**' | rg '\bany\b'  -> vazio
git diff master -- render.yaml .env.example          -> vazio
```
