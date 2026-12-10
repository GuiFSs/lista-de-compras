# STATUS — Migrações do banco no startup dos serviços com banco

**Fase:** Plano (rascunho)
**Próxima ação:** o usuário aprova `PLAN.md` com a frase canônica. Depois: T-00 (ARCHITECTURE-REVIEW), depois T-01 a T-07, cada uma com commit próprio na branch `feature/db-migrations-on-startup`.

## Artefatos

- `SPEC.md`: aprovada em 2026-12-10 (AC-01 a AC-09; decisões D1 advisory lock, D2 fail fast, D3 três serviços).
- `PLAN.md`: rascunho, aguardando aprovação.
- ADR 0015: aceita.

## Bloqueios

- Aprovação do `PLAN.md` pendente.
- Antes do deploy: backup do banco de produção (R-1).
- Migração de produção: ainda não confirmada pelos logs do Render. Após o deploy da correção, a migração `0001` deve rodar sozinha; conferir nos logs.

## Histórico

- 2026-12-10: ADR 0015 e SPEC criados a partir do incidente da aba Menor preço (500 em produção).
- 2026-12-10: SPEC aprovada pelo usuário com D1 (advisory lock), D2 (fail fast) e D3 (três serviços).
- 2026-12-10: PLAN rascunhado. Risco novo: `migrations/` não é copiada para `dist/` (tratado em T-01).
