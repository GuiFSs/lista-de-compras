# Validação — Migrações do banco no startup dos serviços com banco

**Spec:** `docs/features/db-migrations-on-startup/SPEC.md`
**Plano:** `docs/features/db-migrations-on-startup/PLAN.md`
**Data:** 2026-12-10
**Resultado:** Pendente de parecer independente do `feature-validator`. Esta página registra as evidências do implementador; a aprovação formal ainda não foi dada.
**Superfície de UI (do plano):** não (ADR 0008 não se aplica).

## Evidências por critério

| AC | Estado | Evidência automatizada | Evidência contrato/ops | Observação |
| --- | --- | --- | --- | --- |
| AC-01 | evidência coletada | price-history, shopping-list e auth: `run-migrations.integration.spec.ts` ("aplica a migração pendente") passando contra Postgres real. Price-history: smoke do `dist/` com banco vazio, tabela `purchase_items.position` criada, porta aberta. | smoke do dist (ver Comandos) | Smoke de dist feito só no price-history (o serviço do incidente). |
| AC-02 | evidência coletada | os três specs: "não reaplica migrações quando o banco já está atualizado" | — | |
| AC-03 | evidência coletada | os três specs: "rejeita quando uma migração falha" (nada registrado). Processo: `node dist/.../main.js` com credencial errada → exit 1, porta fechada (price-history). | — | Smoke de processo só no price-history. |
| AC-04 | evidência coletada | os três specs: "aplica as migrações uma única vez quando duas instâncias rodam juntas" | — | Não verifiquei que o teste falharia sem o lock (limitação). |
| AC-05 | evidência parcial | `getOrThrow` em `main.ts` (três serviços) | — | Sem teste automatizado dedicado; comportamento de `ConfigService.getOrThrow`. |
| AC-06 | evidência coletada | lint verde em todos os projetos; testes verdes (ver Comandos). Typecheck verde em price-history e auth; shopping-list com 8 erros pré-existentes (ver Pendências). | — | |
| AC-07 | evidência coletada | `git diff master -- render.yaml .env.example` vazio | — | Nenhuma credencial nova. |
| AC-08 | evidência coletada | README seção "Migrações e deploy" | — | |
| AC-09 | evidência coletada | `nx run auth-service:db:migrate` exit 0 (drizzle-kit, mesmo controle `drizzle.__drizzle_migrations`) | — | Seed não foi executado. |

## Checklist de documentação

- [x] Contratos HTTP/eventos coerentes com a implementação (nenhum mudou).
- [x] ADR 0015 versionada.
- [x] README atualizado (seção de migrações e deploy).
- [x] `.env.example` sem mudança (nenhuma variável nova).
- [x] Lição em `docs/lessons/2026-12-10-migracao-no-startup.md`.
- [ ] `STATUS.md` final com próxima ação (push/PR ou concluída). Atualizado após este documento.

## Checklist de design

N/A (sem superfície de UI).

## Verificações transversais

- [x] Contratos refletem a implementação.
- [x] ADR necessária versionada.
- [x] Testes planejados executados; resultados abaixo.
- [x] N/A `npx nx e2e web-e2e` (sem UI).
- [x] Sem segredo ou credencial versionada (nenhum valor real nos arquivos novos; testes usam URLs locais padrão).

## Pendências

- **Typecheck do shopping-list-service com 8 erros pré-existentes** em `outbox-publisher.spec.ts` (1) e `rabbitmq-event-publisher.spec.ts` (7). Confirmado no `master` sem as mudanças desta feature. Não é causado aqui, mas bloqueia `npm run typecheck` na raiz. Ação: corrigir em tarefa separada, com aprovação.
- **Teste instável em auth:** `auth.controller.spec.ts` > "rate limit ... bloqueia até credenciais corretas" estourou o timeout de 5s uma vez sob carga (Nx rodando 9 projetos em paralelo, bcrypt custo 12). Passou nas duas corridas seguintes. Ação: considerar timeout explícito no teste, em tarefa separada.
- **Backup de produção:** o usuário optou por não fazer backup agora. Recomendado antes do deploy, pois a primeira subida aplica o backfill de `position` em dados reais (R-1 do PLAN).
- **Deploy:** nenhum deploy foi feito. Push, PR e merge exigem aprovação separada.
- **Migração de produção:** após o deploy, conferir nos logs do Render se não aparece `Falha ao iniciar` e se a aba Menor preço responde 200.

## Comandos executados

```text
# T-01 — price-history (Postgres real via npm run docker:up)
npx vitest run --config apps/price-history-service/vitest.config.mts .../run-migrations.integration.spec.ts
  -> 4 passed

# T-01/T-02 — lint, typecheck, test do price-history (env limpo com env -i)
npx nx run-many -t lint typecheck test -p price-history-service --skip-nx-cache
  -> Successfully ran targets lint, typecheck, test

# T-02 — build e execução do dist (banco vazio criado para o smoke)
npx nx build price-history-service --skip-nx-cache
  -> dist/apps/price-history-service/migrations/ presente (2 arquivos SQL + meta)
node dist/apps/price-history-service/main.js   (PRICE_HISTORY_DATABASE_URL -> banco vazio)
  -> log "Application is running on: http://0.0.0.0:3902/api"
  -> GET /api/price-history/lowest-prices sem token: 401 (rota ativa)
  -> banco: position existe = true; migrações registradas = 2
node dist/apps/price-history-service/main.js   (credencial errada)
  -> exit=1; log "Falha ao iniciar o price-history-service"; porta fechada

# T-03 — shopping-list
npx vitest run --config apps/shopping-list-service/vitest.config.mts
  -> 24 files passed, 224 tests passed (inclui run-migrations.integration.spec.ts, 4 casos)
npx nx run shopping-list-service:build --skip-nx-cache   -> migrations/ no dist
npx nx run shopping-list-service:typecheck               -> FALHA: 8 erros pré-existentes (ver Pendências)

# T-04 — auth
npx nx run-many -t lint test build -p auth-service --skip-nx-cache   -> Successfully
npx nx run auth-service:typecheck  -> exit 0
npx nx run auth-service:db:migrate -> migrations applied successfully

# T-06 — regressão do monorepo
npx nx run-many -t lint test --skip-nx-cache
  -> 1ª rodada: 1 falha por timeout em auth.controller.spec.ts (rate limit, flake)
  -> 2ª rodada: Successfully ran targets lint, test for 9 projects
```
