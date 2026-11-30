/**
 * Camada de banco de dados com suporte duplo:
 *  - PostgreSQL  → quando DATABASE_URL estiver definida (produção)
 *  - SQLite WASM → caso contrário (desenvolvimento local)
 *
 * Ambos expõem a mesma interface: { run, get, all, exec, transaction, type },
 * sempre usada com await (no SQLite os métodos são síncronos; no PG, Promises),
 * para que os Models não precisem saber qual banco está ativo.
 *
 * O SQL é escrito com placeholders "?" (convertidos para $1, $2... no PG).
 * Diferenças de dialeto (SERIAL x AUTOINCREMENT, NOW() x datetime('now'),
 * RETURNING id, ON CONFLICT x INSERT OR IGNORE) são tratadas por quem monta o
 * SQL, com ramos por db.type (database/setup.js e os models): o adapter não
 * reescreve SQL além dos placeholders.
 */

require('dotenv').config();

let adapter;

/* ─────────────────────────────────────────────
   Adaptador SQLite (desenvolvimento)
───────────────────────────────────────────── */
function makeSqliteAdapter() {
  const { Database } = require('node-sqlite3-wasm');
  const path = require('path');
  const fs   = require('fs');

  const dbPath = path.resolve(process.env.DB_PATH || './database/divine_essence.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);
  db.exec('PRAGMA foreign_keys = ON');
  console.log('🗄️  SQLite conectado:', dbPath);

  const sqlite = {
    // INSERT/UPDATE/DELETE/DDL
    run(sql, params = []) {
      return db.run(sql, params);          // { lastInsertRowid, changes }
    },
    // Retorna uma linha
    get(sql, params = []) {
      return db.get(sql, params);          // objeto ou undefined
    },
    // Retorna várias linhas
    all(sql, params = []) {
      return db.all(sql, params);          // array
    },
    // Executa bloco SQL puro (sem parâmetros)
    exec(sql) {
      return db.exec(sql);
    },
    // Executa fn(tx) dentro de uma transação (COMMIT ou ROLLBACK automático)
    async transaction(fn) {
      db.exec('BEGIN');
      try {
        const resultado = await fn(sqlite);
        db.exec('COMMIT');
        return resultado;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    // Fecha o arquivo do banco (usado pelos testes, para apagar o SQLite temporário)
    async fechar() {
      db.close();
    },
    type: 'sqlite',
  };
  return sqlite;
}

/* ─────────────────────────────────────────────
   Adaptador PostgreSQL (produção)
   Mesma interface async do SQLite, sobre um pg.Pool.
───────────────────────────────────────────── */
function makePgAdapter() {
  const { Pool } = require('pg');

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL.includes('sslmode=disable')
      ? false
      : { rejectUnauthorized: false },
    max: 5,
  });

  console.log('🐘 PostgreSQL conectado via DATABASE_URL');

  // Converte placeholders ? → $1, $2, ... (padrão do pg)
  function convertPlaceholders(sql) {
    let i = 0;
    return sql.replace(/\?/g, () => `$${++i}`);
  }

  // Cria run/get/all sobre qualquer executor (pool ou client de transação)
  function makeQueries(executor) {
    const query = (sql, params = []) =>
      executor.query(convertPlaceholders(sql), params);
    return {
      async run(sql, params = []) {
        const result = await query(sql, params);
        return {
          lastInsertRowid: result.rows[0]?.id || null,
          changes: result.rowCount,
        };
      },
      async get(sql, params = []) {
        return (await query(sql, params)).rows[0] || null;
      },
      async all(sql, params = []) {
        return (await query(sql, params)).rows;
      },
      type: 'postgres',
    };
  }

  return {
    ...makeQueries(pool),
    // Executa fn(tx) numa transação usando um único client do pool
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const resultado = await fn(makeQueries(client));
        await client.query('COMMIT');
        return resultado;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { client.release(); }
    },
    async exec(sql) {
      const client = await pool.connect();
      try {
        // Divide por ; e executa cada statement (o SQL do setup não tem ";" em literais)
        const statements = sql.split(';').map(s => s.trim()).filter(Boolean);
        for (const stmt of statements) {
          await client.query(stmt);
        }
      } finally { client.release(); }
    },
    // Encerra as conexões do pool
    async fechar() {
      await pool.end();
    },
    type: 'postgres',
    pool,
  };
}

/* ─────────────────────────────────────────────
   Exporta o adapter correto
───────────────────────────────────────────── */
function getDb() {
  if (!adapter) {
    adapter = process.env.DATABASE_URL
      ? makePgAdapter()
      : makeSqliteAdapter();
  }
  return adapter;
}

/** Fecha a conexão atual; o próximo getDb() abre outra (útil em testes). */
async function fecharDb() {
  if (!adapter) return;
  const atual = adapter;
  adapter = null;
  await atual.fechar();
}

module.exports = { getDb, fecharDb };
