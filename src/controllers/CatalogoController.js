/**
 * Controller: Catálogo Público
 */
const ProdutoModel   = require('../models/ProdutoModel');
const CategoriaModel = require('../models/CategoriaModel');
const { loja, middlewareLoja } = require('../config/loja');
const { textoSimples, formatarPreco } = require('../config/helpers-view');

const POR_PAGINA = 12;
const LIMITE_DESTAQUES_HOME = 8;
const LIMITE_SUGESTOES_ERRO = 4;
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

/**
 * Categorias com produto para menus, chips e rodapé: [{ nome, total }].
 * Nunca rejeita: se a consulta falhar, registra e devolve [] (a página não cai).
 */
async function obterCategoriasMenu() {
  try {
    return await CategoriaModel.buscarComProdutos();
  } catch (e) {
    console.error('Erro ao carregar as categorias do menu:', e);
    return [];
  }
}

/** Id de produto válido (inteiro positivo) ou null — evita erro de tipo no PG com /produto/abc. */
function idProduto(valor) {
  const n = Number(valor);
  return /^\d+$/.test(String(valor)) && Number.isSafeInteger(n) && n >= 1 ? n : null;
}

class CatalogoController {
  /** Middleware das páginas públicas: define res.locals.categoriasMenu. */
  static async carregarCategoriasMenu(req, res, next) {
    res.locals.categoriasMenu = await obterCategoriasMenu();
    next();
  }

  /**
   * Renderiza a página de erro com o contrato completo da view:
   * titulo, mensagem, codigo, tipoErro ('produto' | 'pagina' | 'interno') e sugestoes.
   * titulo/mensagem só entram se informados: sem eles, a view usa o texto
   * padrão do tipoErro (é o caso de 'produto' e 'pagina').
   * Garante loja, categoriasMenu e anoAtual mesmo quando o erro acontece antes
   * dos middlewares globais (ex.: JSON malformado). Nunca rejeita.
   */
  static async renderizarErro(req, res, { codigo = 500, titulo, mensagem, tipoErro = 'interno' } = {}) {
    try {
      if (res.locals.loja === undefined) middlewareLoja(req, res, () => {});
      if (res.locals.anoAtual === undefined) res.locals.anoAtual = new Date().getFullYear();
      if (res.locals.isAdmin === undefined) res.locals.isAdmin = !!(req.session && req.session.adminId);
      if (!Array.isArray(res.locals.categoriasMenu)) res.locals.categoriasMenu = await obterCategoriasMenu();
    } catch (e) {
      console.error('Erro ao preparar a página de erro:', e);
    }

    let sugestoes = [];
    if (tipoErro === 'produto') {
      try {
        sugestoes = await ProdutoModel.buscarTodos({ limite: LIMITE_SUGESTOES_ERRO });
      } catch (e) {
        console.error('Erro ao buscar sugestões para a página de erro:', e);
      }
    }

    const dados = { codigo, tipoErro, sugestoes };
    if (titulo) dados.titulo = titulo;
    if (mensagem) dados.mensagem = mensagem;
    res.status(codigo).render('erro', dados,
      (erroRender, html) => {
        // Se até a view de erro falhar, responde com texto simples
        if (erroRender) {
          console.error('Falha ao renderizar a página de erro:', erroRender);
          return res.status(500).type('text').send('Erro interno do servidor.');
        }
        res.send(html);
      });
  }

  static async index(req, res) {
    try {
      const [produtosDestaque, totalProdutos] = await Promise.all([
        ProdutoModel.buscarTodos({ destaque: true, limite: LIMITE_DESTAQUES_HOME }),
        ProdutoModel.contar(),
      ]);
      const categorias = res.locals.categoriasMenu || await obterCategoriasMenu();
      res.render('index', { titulo: `${loja.nome} | Fragrâncias marcantes, escolhidas a dedo`,
        produtosDestaque, categorias, totalProdutos, paginaAtual: 'home' });
    } catch (e) {
      console.error(e);
      CatalogoController.renderizarErro(req, res, { codigo: 500, titulo: 'Erro interno',
        mensagem: 'Erro ao carregar a página inicial.' });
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
      const resultado = await buscarPagina(filtros, lerPagina(req.query.pagina));
      // Só categorias com produto; filtrar por uma vazia via URL mostra o estado vazio
      const categorias = res.locals.categoriasMenu || await obterCategoriasMenu();
      const { produtos, total, pagina, totalPaginas, porPagina } = resultado;
      filtros.pagina = pagina;
      res.render('catalogo', { titulo: 'Catálogo — Divine Essence', produtos, categorias,
        filtros, totalResultados: total,
        paginacao: { pagina, totalPaginas, total, porPagina },
        paginaAtual: 'catalogo' });
    } catch (e) {
      console.error(e);
      CatalogoController.renderizarErro(req, res, { codigo: 500, titulo: 'Erro interno',
        mensagem: 'Erro ao carregar o catálogo.' });
    }
  }

  static async detalheProduto(req, res) {
    try {
      const id = idProduto(req.params.id);
      const produto = id === null ? null : await ProdutoModel.buscarPorId(id);
      // Sem titulo/mensagem: a view usa o texto amigável de tipoErro 'produto'
      if (!produto) return CatalogoController.renderizarErro(req, res, { codigo: 404, tipoErro: 'produto' });

      const relacionados = await ProdutoModel.buscarTodos({
        categoria: produto.categoria, excluirId: produto.id, limite: 4 });

      res.render('produto', { titulo: `${produto.nome} | R$ ${formatarPreco(produto.preco)}`, produto, relacionados, paginaAtual: 'catalogo' });
    } catch (e) {
      console.error(e);
      CatalogoController.renderizarErro(req, res, { codigo: 500, titulo: 'Erro interno',
        mensagem: 'Erro ao carregar o produto.' });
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
          // Texto sem marcadores markdown, até 100 caracteres (como os cards do servidor)
          descricao: textoSimples(p.descricao, 100),
          destaque: !!Number(p.destaque) })) });
    } catch (e) {
      console.error(e);
      res.status(500).json({ sucesso: false, mensagem: 'Erro na busca.' });
    }
  }
}

module.exports = CatalogoController;
