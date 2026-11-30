/**
 * Model: Categoria — async, compatível com SQLite e PostgreSQL
 */
const { getDb } = require('../config/database');

class CategoriaModel {
  static async buscarTodas() {
    return getDb().all('SELECT * FROM categorias ORDER BY nome ASC', []);
  }
  /**
   * Categorias com pelo menos um produto, ordenadas por nome: [{ nome, total }].
   * Única consulta que liga categorias a produtos pelo NOME (produtos.categoria
   * é TEXT): ao migrar para categoria_id, basta trocar o JOIN aqui.
   * COUNT volta como string no PG (bigint), daí o Number(). As vazias são
   * filtradas aqui (poucas linhas), sem HAVING, para o SQL rodar também no pg-mem.
   */
  static async buscarComProdutos() {
    const linhas = await getDb().all(
      `SELECT c.nome AS nome, COUNT(p.id) AS total
         FROM categorias c
         LEFT JOIN produtos p ON p.categoria = c.nome
        GROUP BY c.id, c.nome
        ORDER BY c.nome ASC`, []);
    return linhas.map(l => ({ nome: l.nome, total: Number(l.total) })).filter(c => c.total > 0);
  }
  static async buscarPorId(id) {
    return getDb().get('SELECT * FROM categorias WHERE id = ?', [id]);
  }
  static async buscarPorNome(nome) {
    return getDb().get('SELECT * FROM categorias WHERE nome = ?', [nome]);
  }
  static async criar(dados) {
    const db = getDb();
    const isPg = db.type === 'postgres';
    const sql = isPg
      ? 'INSERT INTO categorias (nome, descricao) VALUES (?,?) RETURNING id'
      : 'INSERT INTO categorias (nome, descricao) VALUES (?,?)';
    const r = await db.run(sql, [dados.nome, dados.descricao || '']);
    return this.buscarPorId(r.lastInsertRowid);
  }
  /**
   * Atualiza a categoria. Como os produtos guardam o NOME da categoria,
   * um rename é propagado para os produtos na mesma transação.
   */
  static async atualizar(id, dados) {
    const atual = await this.buscarPorId(id);
    if (!atual) return null;
    await getDb().transaction(async (tx) => {
      await tx.run('UPDATE categorias SET nome = ?, descricao = ? WHERE id = ?',
        [dados.nome, dados.descricao || '', id]);
      if (atual.nome !== dados.nome) {
        await tx.run('UPDATE produtos SET categoria = ? WHERE categoria = ?', [dados.nome, atual.nome]);
      }
    });
    return this.buscarPorId(id);
  }
  static async excluir(id) {
    const db = getDb();
    const cat = await this.buscarPorId(id);
    if (!cat) return false;
    const row = await db.get('SELECT COUNT(*) as total FROM produtos WHERE categoria = ?', [cat.nome]);
    const total = parseInt(row.total || row.count || 0);
    if (total > 0) {
      const erro = new Error(`Não é possível excluir: ${total} produto(s) vinculado(s)`);
      erro.publico = true; // mensagem pensada para o usuário
      throw erro;
    }
    return (await db.run('DELETE FROM categorias WHERE id = ?', [id])).changes > 0;
  }
}

module.exports = CategoriaModel;
