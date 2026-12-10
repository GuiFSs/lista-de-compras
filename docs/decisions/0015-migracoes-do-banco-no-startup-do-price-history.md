# ADR 0015 — Aplicar migrações do banco no startup dos serviços com banco

**Status:** Aceita
**Data:** 2026-12-10

## Contexto

- Em produção, a aba **Menor preço** respondeu 500. A causa mais provável é a
  migração `0001_purchase_item_position` (coluna `purchase_items.position`,
  feature `edit-purchase`) estar aplicada no código, mas não no banco de
  produção. Ainda não foi confirmada pelos logs do Render.
- Hoje as migrações rodam só manualmente: `npx nx run price-history-service:db:migrate`
  (`apps/price-history-service/project.json`). O `render.yaml` não executa
  migrações no build nem no start, e o `main.ts` não migra.
- Resultado: qualquer deploy com migração nova quebra o serviço até alguém
  lembrar de rodar o comando no banco certo.
- O price-history-service é dono exclusivo do banco `price_history` (ADR 0001).
  Quem migra esse banco é o próprio serviço, não outro processo.

## Decisões

### 1. Migrar no startup, antes de aceitar tráfego (opção A)

- Cada serviço com banco (`price-history-service`, `shopping-list-service`,
  `auth-service`) aplica as migrações pendentes do Drizzle **antes** de abrir a
  porta HTTP. Enquanto a migração não termina, o serviço não responde.
- Usa o migrator do `drizzle-orm` com a URL de banco que o próprio serviço já
  usa. Nenhuma credencial nova.
- A lógica fica na infraestrutura (`infrastructure/persistence/drizzle/`), não
  no domínio nem nos casos de uso (arquitetura hexagonal preservada).

### 2. Decisões aprovadas (SPEC de 2026-12-10)

- **Concorrência (D1):** `pg_advisory_lock` em volta da migração. Ao inspecionar
  `node_modules/drizzle-orm/pg-core/dialect.js`, não encontrei lock no migrator:
  sem ele, duas instâncias podem tentar o mesmo `ALTER TABLE` e uma falhar.
- **Falha (D2):** fail fast. O processo encerra com erro e não sobe. A
  alternativa, subir sem migrar, repete o erro atual (500 em rotas que tocam o
  schema novo).
- **Escopo (D3):** os três serviços com banco, cada um só no próprio banco.

### 3. Fora desta decisão

- Pre-deploy command do Render: não adotado agora, porque não confirmei se o
  plano free o suporta.
- Rollback automático de migração: não existe no Drizzle; fica fora de escopo.

## Alternativas descartadas

- **Comando manual no deploy (opção C):** mantém a falha humana que causou o
  incidente.
- **Pre-deploy command no `render.yaml` (opção B):** separa a migração da API,
  mas depende de suporte do plano free que ainda não foi verificado.

## Consequências

- O próximo deploy com a migração `0001` aplica a coluna `position` sozinho,
  corrigindo a produção sem intervenção manual (se a migração passar).
- Startup fica mais lento e acoplado ao banco: se o banco estiver fora, o
  serviço não sobe. Isso é aceito como trade-off do fail fast.
- Exige teste de integração com Postgres real (`docker/compose.dev.yml`).
