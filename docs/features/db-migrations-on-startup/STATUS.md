# STATUS — Migrações do banco no startup dos serviços com banco

**Fase:** Validação (evidências coletadas; parecer do `feature-validator` pendente)
**Branch:** `feature/db-migrations-on-startup`
**Próxima ação:** pedir o parecer independente do `feature-validator`. Depois, decidir sobre push e PR (aprovação separada). Antes do deploy: backup do banco de produção e conferir os logs do Render.

## Artefatos

- `SPEC.md`: aprovada em 2026-12-10 (AC-01 a AC-09; D1 advisory lock, D2 fail fast, D3 três serviços).
- `PLAN.md`: aprovado em 2026-12-10.
- `ARCHITECTURE-REVIEW.md`: aprovada.
- `VALIDATION.md`: evidências registradas; resultado pendente do validator.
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
| T-06 regressão | concluída com ressalvas | sem commit |
| T-07 validação final | aguardando `feature-validator` | — |

## Bloqueios e ressalvas

- Typecheck do shopping-list com 8 erros **pré-existentes** no `master` (`outbox-publisher.spec.ts`, `rabbitmq-event-publisher.spec.ts`). Fora do escopo desta feature; decisão pendente.
- Teste de rate limit do auth instável sob carga (passou em 2 de 3 corridas). Decisão pendente.
- Backup de produção: optado por não fazer agora. Recomendado antes do deploy (R-1).
- Migração de produção: ainda não confirmada pelos logs. Após o deploy, a migração `0001` deve rodar sozinha.

## Histórico

- 2026-12-10: ADR 0015 e SPEC criados a partir do incidente da aba Menor preço (500 em produção).
- 2026-12-10: SPEC aprovada (D1 advisory lock, D2 fail fast, D3 três serviços). PLAN aprovado.
- 2026-12-10: T-00 a T-06 concluídas, com evidências em `VALIDATION.md`.
