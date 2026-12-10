# STATUS — Migrações do banco no startup dos serviços com banco

**Fase:** Concluída (validada e aprovada pelo `feature-validator` em 2026-12-10)
**Branch:** `feature/db-migrations-on-startup`
**Próxima ação:** aguardar aprovação explícita do usuário para commit da validação (T-07), push, PR e merge (decisões separadas). Antes do deploy: backup recomendado do banco de produção (R-1) e conferência dos logs do Render pós-deploy.

## Artefatos

- `SPEC.md`: aprovada em 2026-12-10 (AC-01 a AC-09; D1 advisory lock, D2 fail fast, D3 três serviços).
- `PLAN.md`: aprovado em 2026-12-10.
- `ARCHITECTURE-REVIEW.md`: aprovada.
- `VALIDATION.md`: **Aprovada** pelo `feature-validator` em 2026-12-10 (AC-01 a AC-09 aprovados).
- ADR 0015: aceita.

## Tarefas

| T | Estado | Commit |
| --- | --- | --- |
| T-00 ARCHITECTURE-REVIEW e docs | concluída | `31a75d5` |
| T-01 helper + build do price-history | concluída | `5154406` |
| T-02 prova de dist do price-history | concluída (smoke) | sem commit de código (evidência em VALIDATION) |
| T-03 shopping-list | concluída | `93f7552` |
| T-04 auth | concluída | `01935d0` |
| T-05 documentação e lição | concluída | `ed6f1b4` |
| T-06 regressão | concluída com ressalvas não bloqueantes | sem commit |
| T-07 validação final (`feature-validator`) | concluída (**Aprovada**) | pendente de commit pelo orquestrador |

## Bloqueios e ressalvas

- **Sem bloqueios para o aceite da feature.**
- Typecheck do `shopping-list-service` com 8 erros **pré-existentes** no `master` (`outbox-publisher.spec.ts`, `rabbitmq-event-publisher.spec.ts`): não bloqueia AC-06; acompanhar em tarefa separada.
- Teste de rate limit em `auth.controller.spec.ts` estourou timeout uma vez sob carga paralela (passou em 113ms na validação independente): não bloqueia AC-06; avaliar timeout explícito em tarefa separada.
- Backup de produção: optado por não fazer agora; recomendado antes do deploy (R-1).
- Migração de produção: conferir nos logs do Render após o deploy (ausência de `Falha ao iniciar` e resposta 200 na aba Menor preço).

## Último handoff

```text
Tarefa: T-07
Estado: concluída
Arquivos alterados: docs/features/db-migrations-on-startup/VALIDATION.md, docs/features/db-migrations-on-startup/STATUS.md
ACs cobertos: AC-01, AC-02, AC-03, AC-04, AC-05, AC-06, AC-07, AC-08, AC-09 (todos aprovados)
Testes executados: run-migrations.integration.spec.ts nos 3 serviços (4/4 cada, Postgres real); nx run-many -t lint e build nos 3 serviços (verdes, dist/.../migrations confirmado); nx run-many -t typecheck em price-history e auth (verdes) e shopping-list (8 erros pré-existentes em specs não tocados); startup dos 3 dist/ sem URL em env -i (exit 1 com Configuration key does not exist); auth.controller.spec.ts (17/17, 113ms); nx run auth-service:db:migrate (exit 0)
Decisões registradas: parecer Aprovada em VALIDATION.md (sem bloqueios; pendências pré-existentes/operacionais separadas)
Pendências: dívidas pré-existentes fora de escopo (typecheck de 2 specs de messaging do shopping-list; timeout do rate limit do auth sob carga paralela) e ações operacionais de deploy (backup de produção + conferência de logs no Render)
Próximo passo recomendado: orquestrador commita T-07 e solicita aprovação explícita do usuário para push e criação de PR (e, separadamente, merge)
```

## Histórico

- 2026-12-10: ADR 0015 e SPEC criados a partir do incidente da aba Menor preço (500 em produção).
- 2026-12-10: SPEC aprovada (D1 advisory lock, D2 fail fast, D3 três serviços). PLAN aprovado.
- 2026-12-10: T-00 a T-06 concluídas, com evidências em `VALIDATION.md`.
- 2026-12-10: T-07 concluída — `feature-validator` aprovou AC-01 a AC-09 após revalidação independente.
