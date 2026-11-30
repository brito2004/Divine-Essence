# Divine Essence — Convenções do projeto

Catálogo online de perfumaria (Node.js + Express 4 + EJS). Vendas acontecem pelo WhatsApp;
não há carrinho nem pagamento. Produção roda no Railway (PostgreSQL + Cloudinary).

## Arquitetura
- `src/app.js` — entrada; helmet, sessão, flash, rotas. Roda `database/setup.js` no boot.
- `src/config/database.js` — adapter duplo: **SQLite** (dev, `node-sqlite3-wasm`) quando não há
  `DATABASE_URL`, **PostgreSQL** (prod) quando há. Interface única e async:
  `run / get / all / exec / transaction(fn)` e `type` (`'sqlite'` | `'postgres'`).
- `src/models/` — SQL com placeholders `?` (o adapter converte para `$1..` no PG).
- `src/controllers/` — classes com métodos `static async`; sempre `try/catch` (Express 4 não
  captura rejeições async).
- `src/views/` — EJS. Público usa `partials/header` + `partials/footer`; admin tem layout próprio
  com `partials/admin-sidebar`.
- `src/middlewares/` — `auth.js` (requireAuth), `csrf.js`, `upload.js` (Cloudinary).
- Produtos guardam o **nome** da categoria (`produtos.categoria` TEXT), não um id.

## Regras obrigatórias
- **Nomes em português** (variáveis, funções, mensagens), como no resto do código.
- **Escape no EJS:** dados sempre com `<%= %>`. `<%-` só para `include`.
- **Nunca montar JavaScript inline com dados do banco**: use atributos `data-*`.
- **Todo formulário POST do admin** precisa de
  `<input type="hidden" name="_csrf" value="<%= csrfToken %>">`.
- **SQL compatível com os dois bancos.** Diferenças conhecidas: `LIKE` diferencia maiúsculas no
  PG (use `LOWER(col) LIKE LOWER(?)`); `NOW()` vs `datetime('now')`; `RETURNING id` só no PG;
  `NUMERIC` do PG volta como string (use `Number()` na view).
- **Nada de credenciais, números de telefone ou segredos fixos no código.** Use env/config.
- **Não commitar, não dar push, não tocar em produção** (Railway, banco de prod, Cloudinary de
  prod). Isso é decisão do usuário, tomada pelo coordenador.

## Como testar localmente
```bash
npm test       # integração (node:test + supertest em test/): SQLite temporário, sem rede nem .env
npm run lint   # ESLint (eslint.config.js); o ESLint 10 exige Node >= 20.19 (o app roda em >= 18)

# servidor isolado: banco SQLite temporário, porta própria
DB_PATH=<scratchpad>/teste.db PORT=3456 ADMIN_SENHA= node src/app.js
```
- Admin de dev: `admin@divineessence.com` / `admin-dev-123` (criado quando `ADMIN_SENHA` vazia).
- Rotas admin exigem CSRF: faça GET na página, extraia `name="_csrf" value="..."` do HTML e
  envie no POST com o mesmo cookie jar (`curl -b jar -c jar`).
- O login tem rate limit (10 falhas / 15 min por IP): reinicie o servidor se estourar.
- Sem Docker ativo, o PG pode ser simulado com `pg-mem` **instalado fora do projeto**
  (ele não suporta ROLLBACK).
- Sempre pare o servidor de teste e apague arquivos temporários ao terminar.

## Agentes
Especialistas em `.claude/agents/`; o coordenador é ativado com `/coordenar` (`.claude/skills/coordenar/`).
