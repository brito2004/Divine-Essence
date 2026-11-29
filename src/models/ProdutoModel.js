/**
 * Model: Produto — compatível com SQLite e PostgreSQL
 */
const { getDb } = require('../config/database');

/**
 * Monta o WHERE comum a buscarTodos e contar, para que o total bata com a lista.
 * Filtros: categoria (nome; 'todas' ou vazio = sem filtro), busca (texto),
 * destaque (truthy = só destaques), excluirId (omite um produto).
 */
function montarWhere(filtros = {}) {
  let where = ' WHERE 1=1';
  const params = [];
  if (filtros.categoria && filtros.categoria !== 'todas') {
    where += ' AND categoria = ?'; params.push(filtros.categoria);
  }
  if (filtros.busca) {
    // LOWER(...) LIKE LOWER(?): sem diferenciar maiúsculas nos dois bancos
    where += ' AND (LOWER(nome) LIKE LOWER(?) OR LOWER(descricao) LIKE LOWER(?) OR LOWER(categoria) LIKE LOWER(?))';
    const t = `%${filtros.busca}%`; params.push(t, t, t);
  }
  if (filtros.destaque) { where += ' AND destaque = 1'; }
  if (filtros.excluirId !== undefined && filtros.excluirId !== null) {
    where += ' AND id <> ?'; params.push(filtros.excluirId);
  }
  return { where, params };
}

function inteiroValido(v, minimo) {
  const n = Number(v);
  return Number.isInteger(n) && n >= minimo ? n : null;
}

class ProdutoModel {
  static async buscarTodos(filtros = {}) {
    const db = getDb();
    const { where, params } = montarWhere(filtros);
    let query = 'SELECT * FROM produtos' + where;

    // Só ordenações da lista fixa; id DESC desempata para paginação estável
    switch (filtros.ordenacao) {
      case 'preco_asc':  query += ' ORDER BY preco ASC, id DESC';  break;
      case 'preco_desc': query += ' ORDER BY preco DESC, id DESC'; break;
      case 'nome_asc':   query += ' ORDER BY nome ASC, id DESC';   break;
      default:           query += ' ORDER BY created_at DESC, id DESC';
    }

    const limite = inteiroValido(filtros.limite, 1);
    if (limite !== null) {
      query += ' LIMIT ? OFFSET ?';
      params.push(limite, inteiroValido(filtros.offset, 0) ?? 0);
    }
    return db.all(query, params);
  }

  static async buscarPorId(id) {
    return getDb().get('SELECT * FROM produtos WHERE id = ?', [id]);
  }

  static async criar(dados) {
    const db = getDb();
    // PostgreSQL precisa de RETURNING id para obter o lastInsertRowid
    const isPg = db.type === 'postgres';
    const sql = isPg
      ? `INSERT INTO produtos (nome,descricao,preco,categoria,imagem,destaque) VALUES (?,?,?,?,?,?) RETURNING id`
      : `INSERT INTO produtos (nome,descricao,preco,categoria,imagem,destaque) VALUES (?,?,?,?,?,?)`;

    const result = await db.run(sql, [
      dados.nome, dados.descricao || '', parseFloat(dados.preco),
      dados.categoria, dados.imagem || 'placeholder.svg', dados.destaque ? 1 : 0
    ]);
    const id = isPg ? result.lastInsertRowid : result.lastInsertRowid;
    return this.buscarPorId(id);
  }

  static async atualizar(id, dados) {
    const db = getDb();
    const campos = [], valores = [];
    if (dados.nome !== undefined)      { campos.push('nome = ?');      valores.push(dados.nome); }
    if (dados.descricao !== undefined)  { campos.push('descricao = ?'); valores.push(dados.descricao); }
    if (dados.preco !== undefined)      { campos.push('preco = ?');     valores.push(parseFloat(dados.preco)); }
    if (dados.categoria !== undefined)  { campos.push('categoria = ?'); valores.push(dados.categoria); }
    if (dados.imagem !== undefined)     { campos.push('imagem = ?');    valores.push(dados.imagem); }
    if (dados.destaque !== undefined)   { campos.push('destaque = ?');  valores.push(dados.destaque ? 1 : 0); }
    campos.push(db.type === 'postgres' ? "updated_at = NOW()" : "updated_at = datetime('now')");
    valores.push(id);
    await db.run(`UPDATE produtos SET ${campos.join(', ')} WHERE id = ?`, valores);
    return this.buscarPorId(id);
  }

  static async excluir(id) {
    const r = await getDb().run('DELETE FROM produtos WHERE id = ?', [id]);
    return r.changes > 0;
  }

  static async contar(filtros = {}) {
    const { where, params } = montarWhere(filtros);
    const row = await getDb().get('SELECT COUNT(*) as total FROM produtos' + where, params);
    return parseInt(row.total || row.count || 0);
  }
}

module.exports = ProdutoModel;
