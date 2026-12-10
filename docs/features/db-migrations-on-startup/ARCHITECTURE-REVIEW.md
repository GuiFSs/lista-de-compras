# ARCHITECTURE-REVIEW — Migrações do banco no startup

**Status:** Aprovada para implementação (revisão do próprio fluxo SDD, 2026-12-10)
**Escopo:** cada serviço com banco (`price-history-service`, `shopping-list-service`, `auth-service`) migra o próprio banco no startup.

## Verificações

- **Ownership (ADR 0001):** cada serviço usa somente a URL do próprio banco. Nenhum serviço migra o banco de outro.
- **Contratos:** nenhum contrato HTTP ou de evento muda. A migração acontece antes de `app.listen`, então nenhuma requisição chega antes do schema estar pronto.
- **Mensageria:** o consumidor AMQP do price-history inicia no `onApplicationBootstrap`, que roda em `listen`. Ele só começa depois da migração.
- **Hexagonal:** o helper fica em `infrastructure/persistence/drizzle/`. Domínio e casos de uso não mudam.
- **Segredos:** nenhuma credencial nova. Os testes usam o banco de desenvolvimento via URL já existente, com schema temporário.
- **Build:** a pasta `migrations/` precisa ser copiada para `dist/` (asset do webpack). Sem isso, o startup não encontra as migrações.

## Decisões

- D1 (advisory lock por serviço), D2 (fail fast) e D3 (três serviços) estão na SPEC aprovada e no ADR 0015.
- Cada serviço mantém a própria cópia do helper, seguindo a convenção do projeto.

## Riscos aceitos

- Três cópias do mesmo helper. Se a regra crescer, extrair uma lib compartilhada (dívida registrada).
- Startup mais lento e acoplado ao banco: se o banco cair, o serviço não sobe. É o trade-off do fail fast.
