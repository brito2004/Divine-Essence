/**
 * Camada de banco de dados com suporte duplo:
 *  - PostgreSQL  → quando DATABASE_URL estiver definida (produção)
 *  - SQLite WASM → caso contrário (desenvolvimento local)
 *
 * Ambos expõem a mesma interface: { run, get, all, exec }
 * para que os Models não precisem saber qual banco está ativo.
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
    // Executa SQL sem retorno (CREATE, INSERT sem RETURNING, etc.)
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

  // Converte AUTOINCREMENT → SERIAL, datetime('now') → NOW(), etc.
  function convertSql(sql) {
    return sql
      .replace(/INTEGER PRIMARY KEY AUTOINCREMENT/gi, 'SERIAL PRIMARY KEY')
      .replace(/datetime\('now'\)/gi, "NOW()")
      .replace(/DEFAULT CURRENT_TIMESTAMP/gi, 'DEFAULT NOW()')
      .replace(/\bTEXT\b/g, 'TEXT')          // já compatível
      .replace(/\bREAL\b/g, 'NUMERIC')
      .replace(/INSERT OR IGNORE/gi, 'INSERT')
      .replace(/ON CONFLICT.*$/gim, 'ON CONFLICT DO NOTHING');
  }

  // Cria run/get/all sobre qualquer executor (pool ou client de transação)
  function makeQueries(executor) {
    const query = (sql, params = []) =>
      executor.query(convertPlaceholders(convertSql(sql)), params);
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
        // Divide por ; e executa cada statement
        const statements = sql.split(';').map(s => s.trim()).filter(Boolean);
        for (const stmt of statements) {
          await client.query(convertSql(stmt));
        }
      } finally { client.release(); }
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

module.exports = { getDb };
