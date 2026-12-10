# Lições — migração no startup e o 500 da aba Menor preço (2026-12-10)

**Contexto:** a aba **Menor preço** respondeu 500 em produção depois de um deploy.
A feature `edit-purchase` tinha adicionado a coluna `purchase_items.position` e
a migração `0001` precisava ser aplicada à mão. Este documento não é uma ADR; a
decisão está em [ADR 0015](../decisions/0015-migracoes-do-banco-no-startup-do-price-history.md).

## 1. Código novo sem schema novo é um deploy quebrado

- **O que aconteceu:** o Render publicou o código que lê `position`. O banco de
  produção não tinha a coluna. O erro do Postgres (`column "position" does not
  exist`) virou 500 genérico pelo `safely()` do controller, e o detalhe ficou só no log.
- **Por que importa:** o 500 não diz "migração pendente". Quem olha a tela vê
  "algo deu errado", e a causa só aparece nos logs do serviço.
- **O que fazemos agora:** o serviço migra o próprio banco antes de abrir a porta.
  Se a migração falhar, ele não sobe, e a falha aparece no log com a mensagem
  `Falha ao iniciar o <serviço>`.

## 2. Migração no startup precisa de lock e de falha explícita

- Duas instâncias subindo juntas podem ler "nada aplicado" ao mesmo tempo e
  tentar o mesmo `ALTER TABLE`. O migrator do Drizzle não traz lock (confirmado
  em `node_modules/drizzle-orm/pg-core/dialect.js`).
- A solução é `pg_advisory_lock` numa conexão dedicada, que segura o lock até o
  fim da migração. O teste de concorrência prova que cada migração roda uma vez.
- Falha não pode ser engolida: o `bootstrap()` ganhou `catch` com `process.exit(1)`.

## 3. Arquivo que o runtime lê precisa estar no artefato de build

- O `migrate()` lê a pasta `migrations/` do disco em tempo de execução. O build
  do webpack não copia essa pasta por padrão. Sem o asset, o serviço nem chegava
  a aplicar nada.
- Antes de dar o problema como resolvido, rodamos o `dist/` contra um banco
  vazio e conferimos a tabela, em vez de confiar só no build passar.

## 4. Teste de migração não pode mexer no banco real

- Os testes criam um schema temporário e apontam o `search_path` (via `options`
  da URL) e o controle `__drizzle_migrations` para ele. Assim não tocam em
  `purchases` nem em `users`, mesmo quando o `.env` aponta para o banco de dev
  (ver a lição de 2026-11-07).
- Atenção: `migrationsSchema` precisa acompanhar o `search_path`. Sem isso, o
  controle fica no schema `drizzle` compartilhado e a segunda execução "acha"
  que já aplicou tudo.

## 5. Variável de ambiente no shell persiste entre comandos

- Durante a validação, exportei uma URL com senha errada para testar a falha e
  ela continuou no ambiente dos comandos seguintes. O resultado foi um erro de
  autenticação que não tinha relação com o código.
- Regra prática: testes de cenário de falha rodam com `env -i` ou em subshell.
