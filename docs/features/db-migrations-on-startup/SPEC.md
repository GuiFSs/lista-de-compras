# SPEC — Migrações do banco no startup dos serviços com banco

**Status:** Aprovada
**ADR:** [0015](../../decisions/0015-migracoes-do-banco-no-startup-do-price-history.md)

Aprovado pelo usuário em 2026-12-10

## Objetivo

Impedir que um serviço suba com o schema do próprio banco desatualizado. Hoje a
aba **Menor preço** responde 500 em produção quando a migração
`0001_purchase_item_position` não foi aplicada manualmente. O mesmo risco vale
para `auth-service` e `shopping-list-service`, que também têm `db:migrate`
manual.

## Fora de escopo

- Pre-deploy command do Render.
- Rollback de migração.
- Qualquer mudança de UI ou de contrato HTTP ou de evento.
- Mudança de ownership: cada serviço migra só o próprio banco.

## Decisões aprovadas

- **D1 — Concorrência:** `pg_advisory_lock` em volta da migração. Só uma
  instância migra; as demais esperam e encontram o banco atualizado.
- **D2 — Falha:** se a migração falhar, o processo encerra com erro e não sobe
  (fail fast).
- **D3 — Escopo:** `price-history-service`, `shopping-list-service` e
  `auth-service`, cada um migrando o próprio banco.

## Critérios de aceite

Valem para cada um dos três serviços, salvo indicação.

- **AC-01:** ao subir com o banco em schema anterior, o serviço aplica as
  migrações pendentes **antes** de aceitar requisições. Verificação: teste de
  integração com Postgres real; uma rota de leitura responde 200 depois do
  startup (no price-history, `GET /api/price-history/lowest-prices`).
- **AC-02:** ao subir com o banco já atualizado, nenhuma migração é reaplicada
  e o startup não falha. Verificação: teste de integração com segunda subida.
- **AC-03 (D2):** se uma migração falhar, o processo encerra com código diferente
  de zero e não abre a porta HTTP. Verificação: teste com migração inválida.
- **AC-04 (D1):** duas subidas simultâneas aplicam cada migração uma única vez e
  nenhuma falha por concorrência. Verificação: teste de integração com duas
  migrações concorrentes.
- **AC-05:** sem a variável de URL do banco do serviço, o startup falha com erro
  de configuração claro (comportamento atual preservado).
- **AC-06:** `npm run lint` e `npm test` passam; nenhum `any` introduzido.
- **AC-07:** nenhuma credencial versionada. `.env.example` e `render.yaml` não
  ganham valores reais.
- **AC-08:** a documentação de deploy descreve que as migrações rodam no startup
  e como conferir o resultado nos logs.
- **AC-09:** o `auth-service` mantém o `db:migrate` manual de seed/dev
  funcionando (o alvo `db:migrate` continua existindo em `project.json`).

## Contratos afetados

- Nenhum contrato HTTP ou de evento muda.
- Ownership: cada serviço continua dono exclusivo do próprio banco.
