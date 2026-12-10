# PLAN — Migrações do banco no startup dos serviços com banco

**Status:** Rascunho (aguardando aprovação)
**SPEC:** [SPEC.md](SPEC.md) (aprovada em 2026-12-10)
**ADR:** [0015](../../decisions/0015-migracoes-do-banco-no-startup-do-price-history.md)
**Superfície de UI:** não. Mudança só de backend e de inicialização; não há tela
nem E2E Playwright (ADR 0008 não se aplica).

Aprovado pelo usuário em 2026-12-10

## Decisão técnica que este plano assume

Cada serviço ganha um helper de migração na própria camada de infraestrutura
(`infrastructure/persistence/drizzle/`). A lógica é a mesma nos três, com uma
cópia por serviço, seguindo a convenção do projeto (cada serviço mantém a
própria cópia, sem lib compartilhada). O helper:

1. abre uma conexão `pg.Client` dedicada com a URL do próprio serviço;
2. executa `pg_advisory_lock(<chave fixa por serviço>)` (D1);
3. roda `migrate(drizzle(client), { migrationsFolder })`;
4. libera o lock e fecha a conexão;
5. se qualquer passo falhar, lança erro (D2).

O `main.ts` chama o helper **antes** de `app.listen`. Como o `bootstrap()` não
tem `catch`, uma rejeição derruba o processo com código diferente de zero
(D2 / AC-03).

## Risco identificado: pasta de migrações no build

O build do Nx não copia `migrations/` para `dist/`. Hoje nenhum `project.json`
de serviço declara `assets`. Se o helper usar um caminho relativo ao código
compilado, o serviço não encontra as migrações em produção. A T-01 resolve isso
via `assets` no target `build` (ou um caminho resolvido a partir da raiz), e a
T-02 prova com um build limpio e a execução de `dist/`.

## Tarefas

### T-00 — ARCHITECTURE-REVIEW
- **Agente:** `architecture-review`
- **ACs:** AC-06, AC-07 (ownership e segredos)
- **Arquivos:** `docs/features/db-migrations-on-startup/ARCHITECTURE-REVIEW.md`
- **Entrega:** confirmar que cada serviço migra só o próprio banco, que não há
  nova credencial e que a camada de infraestrutura é a dona do helper.
- **Teste/evidência:** parecer aprovado registrado no STATUS.

### T-01 — Helper de migração e build do price-history-service
- **Agente:** `backend-dev`
- **ACs:** AC-01, AC-02, AC-03, AC-04, AC-05
- **Arquivos permitidos:**
  - `apps/price-history-service/src/infrastructure/persistence/drizzle/run-migrations.ts` (novo)
  - `apps/price-history-service/src/infrastructure/persistence/drizzle/run-migrations.integration.spec.ts` (novo)
  - `apps/price-history-service/project.json` (assets do build para a pasta de migrações)
  - `apps/price-history-service/src/main.ts`
- **Testes (Postgres real, `npm run docker:up`):**
  - AC-01: banco com `0000` apenas; helper aplica `0001`; `position` existe.
  - AC-02: segunda chamada não reaplica e não falha.
  - AC-04: duas chamadas concorrentes aplicam cada migração uma vez.
  - AC-05: URL ausente falha com erro de configuração (já coberto por `getOrThrow`).
  - AC-03: migração inválida lança erro, e o `main` não chega a `listen`.
- **Dependências:** T-00.

### T-02 — Prova de build e de execução do dist (price-history-service)
- **Agente:** `test-engineer`
- **ACs:** AC-01, AC-03
- **Evidência:** `npx nx build price-history-service` limpo; `node dist/apps/price-history-service/main.js` com banco em `0000` migra e responde 200 em `GET /api/price-history/lowest-prices`; com migração inválida, código de saída diferente de zero e porta não aberta.
- **Dependências:** T-01.

### T-03 — shopping-list-service
- **Agente:** `backend-dev`
- **ACs:** AC-01 a AC-05 (mesmos critérios, banco do shopping-list)
- **Arquivos permitidos:**
  - `apps/shopping-list-service/src/infrastructure/persistence/drizzle/run-migrations.ts` (novo)
  - `apps/shopping-list-service/src/infrastructure/persistence/drizzle/run-migrations.integration.spec.ts` (novo)
  - `apps/shopping-list-service/project.json`
  - `apps/shopping-list-service/src/main.ts`
- **Dependências:** T-02 (mesmo padrão já validado; sequencial por padrão do SDD).

### T-04 — auth-service
- **Agente:** `backend-dev`
- **ACs:** AC-01 a AC-05, AC-09
- **Arquivos permitidos:**
  - `apps/auth-service/src/infrastructure/persistence/drizzle/run-migrations.ts` (novo)
  - `apps/auth-service/src/infrastructure/persistence/drizzle/run-migrations.integration.spec.ts` (novo)
  - `apps/auth-service/project.json` (assets; manter `db:migrate` e `seed`)
  - `apps/auth-service/src/main.ts`
- **Atenção:** o `seed` continua dependendo de `db:migrate`; o seed não deve
  ser afetado pelo startup.
- **Dependências:** T-03.

### T-05 — Documentação e lições
- **Agente:** `backend-dev` (com revisão do `sdd-orchestrator`)
- **ACs:** AC-07, AC-08
- **Arquivos permitidos:**
  - `README.md` ou `docs/` (seção de deploy: migração no startup e onde ver nos logs)
  - `.env.example` (somente se houver variável nova; não esperada)
  - `docs/lessons/2026-12-10-migracao-no-startup.md` (aprendizado didático)
- **Dependências:** T-04.

### T-06 — Validação de regressão
- **Agente:** `test-engineer`
- **ACs:** AC-06
- **Evidência:** `npm run lint`, `npm test`, `npm run typecheck` com resultado registrado; `npx nx e2e web-e2e` não é exigido (sem UI), mas a suíte de integração dos três serviços deve passar.
- **Dependências:** T-05.

### T-07 — Validação final
- **Agente:** `feature-validator`
- **ACs:** todos (SPEC)
- **Evidência:** `VALIDATION.md` com comando e resultado por AC.
- **Dependências:** T-06.

## Riscos

- **R-1 (migração em produção):** a primeira subida com a correção aplica
  `0001` em produção. O backfill de `position` roda sobre dados reais. Antes do
  deploy, recomendar backup do banco de produção (ação do usuário).
- **R-2 (Render free):** se o `startCommand` não tiver o caminho das migrações,
  o serviço cai. Coberto por T-02.
- **R-3 (testes de integração apagam dados):** o teste do price-history já
  trunca o banco de DEV. Os novos testes devem usar banco dedicado ou schema
  temporário, não o banco de desenvolvimento com dados (documentar no próprio teste).
- **R-4 (duplicação de helper):** três cópias seguem a convenção do projeto;
  registrar como dívida se a regra crescer.

## Evidência esperada por AC

| AC | Evidência |
|----|-----------|
| AC-01 | teste de integração (T-01, T-03, T-04) + prova de dist (T-02) |
| AC-02 | teste de integração de segunda subida |
| AC-03 | teste de migração inválida + smoke de exit code (T-02) |
| AC-04 | teste de concorrência com duas chamadas |
| AC-05 | teste de URL ausente |
| AC-06 | `npm run lint`, `npm test`, `npm run typecheck` (T-06) |
| AC-07 | revisão de diff de `render.yaml` e `.env.example` |
| AC-08 | revisão da documentação de deploy (T-05) |
| AC-09 | `npm run auth:seed` ou `nx run auth-service:seed` após a mudança |
