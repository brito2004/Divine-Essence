/**
 * Controller: Catálogo Público
 */
const ProdutoModel   = require('../models/ProdutoModel');
const CategoriaModel = require('../models/CategoriaModel');

const POR_PAGINA = 12;
const ORDENACOES = ['preco_asc', 'preco_desc', 'nome_asc'];

/** Página pedida na query: inteiro >= 1; qualquer outra coisa vira 1. */
function lerPagina(valor) {
  const n = Number(valor);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/**
 * Busca uma página de produtos com os filtros dados e o total filtrado.
 * Se a página pedida passar da última (e houver resultados), usa a última.
 */
async function buscarPagina(filtros, paginaPedida) {
  const total = await ProdutoModel.contar(filtros);
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(paginaPedida, totalPaginas);
  const produtos = await ProdutoModel.buscarTodos({ ...filtros,
    limite: POR_PAGINA, offset: (pagina - 1) * POR_PAGINA });
  return { produtos, total, pagina, totalPaginas, porPagina: POR_PAGINA };
}

class CatalogoController {
  static async index(req, res) {
    try {
      const [produtosDestaque, categorias, totalProdutos] = await Promise.all([
        ProdutoModel.buscarTodos({ destaque: true }),
        CategoriaModel.buscarTodas(),
        ProdutoModel.contar(),
      ]);
      res.render('index', { titulo: 'Divine Essence — Fragrâncias que contam histórias',
        produtosDestaque, categorias, totalProdutos, paginaAtual: 'home' });
    } catch (e) {
      console.error(e);
      res.status(500).render('erro', { mensagem: 'Erro ao carregar a página inicial.', codigo: 500 });
    }
  }

  static async catalogo(req, res) {
    try {
      const { busca, categoria, ordem } = req.query;
      const filtros = {
        busca: typeof busca === 'string' ? busca.trim() : '',
        categoria: typeof categoria === 'string' && categoria ? categoria : 'todas',
        ordenacao: ORDENACOES.includes(ordem) ? ordem : '',
        destaque: req.query.destaque === '1',
      };
      const [resultado, categorias] = await Promise.all([
        buscarPagina(filtros, lerPagina(req.query.pagina)),
        CategoriaModel.buscarTodas(),
      ]);
      const { produtos, total, pagina, totalPaginas, porPagina } = resultado;
      filtros.pagina = pagina;
      res.render('catalogo', { titulo: 'Catálogo — Divine Essence', produtos, categorias,
        filtros, totalResultados: total,
        paginacao: { pagina, totalPaginas, total, porPagina },
        paginaAtual: 'catalogo' });
    } catch (e) {
      console.error(e);
      res.status(500).render('erro', { mensagem: 'Erro ao carregar o catálogo.', codigo: 500 });
    }
  }

  static async detalheProduto(req, res) {
    try {
      const produto = await ProdutoModel.buscarPorId(req.params.id);
      if (!produto) return res.status(404).render('erro',
        { titulo: 'Produto não encontrado', mensagem: 'Produto removido ou inexistente.', codigo: 404 });

      const relacionados = await ProdutoModel.buscarTodos({
        categoria: produto.categoria, excluirId: produto.id, limite: 4 });

      res.render('produto', { titulo: `${produto.nome} — Divine Essence`, produto, relacionados, paginaAtual: 'catalogo' });
    } catch (e) {
      console.error(e);
      res.status(500).render('erro', { mensagem: 'Erro ao carregar o produto.', codigo: 500 });
    }
  }

  static async buscaAjax(req, res) {
    try {
      const { q, categoria, ordem } = req.query;
      const filtros = {
        busca: typeof q === 'string' ? q.trim() : '',
        categoria: typeof categoria === 'string' && categoria ? categoria : 'todas',
        ordenacao: ORDENACOES.includes(ordem) ? ordem : '',
        destaque: req.query.destaque === '1',
      };
      const { produtos, total, pagina, totalPaginas, porPagina } =
        await buscarPagina(filtros, lerPagina(req.query.pagina));
      res.json({ sucesso: true, total, pagina, totalPaginas, porPagina,
        produtos: produtos.map(p => ({ id: p.id, nome: p.nome, categoria: p.categoria,
          preco: Number(p.preco), imagem: p.imagem,
          descricao: (p.descricao || '').substring(0, 100),
          destaque: !!Number(p.destaque) })) });
    } catch (e) {
      console.error(e);
      res.status(500).json({ sucesso: false, mensagem: 'Erro na busca.' });
    }
  }
}

module.exports = CatalogoController;
