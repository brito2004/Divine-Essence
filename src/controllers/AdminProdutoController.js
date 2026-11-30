/**
 * Controller: Administração de Produtos — async
 */
const ProdutoModel   = require('../models/ProdutoModel');
const CategoriaModel = require('../models/CategoriaModel');
const CatalogoController = require('./CatalogoController');
const { processarUploadImagem, removerImagem } = require('../middlewares/upload');

/**
 * Valida o preço vindo do formulário (aceita vírgula decimal).
 * Retorna o número (> 0, finito) ou null se inválido.
 */
function validarPreco(preco) {
  if (preco === undefined || preco === null) return null;
  const texto = String(preco).trim();
  // Só dígitos com até 2 casas decimais (ponto ou vírgula): recusa 0x10, 1e3 etc.
  if (!/^\d+([.,]\d{1,2})?$/.test(texto)) return null;
  const valor = Number(texto.replace(',', '.'));
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

/** Mensagem para o usuário: só erros marcados como públicos mostram o texto original. */
function mensagemErro(e, padrao) {
  return e && e.publico ? e.message : padrao;
}

class AdminProdutoController {
  static async dashboard(req, res) {
    try {
      const [totalProdutos, produtosDestaque, categorias, ultimosProdutos] = await Promise.all([
        ProdutoModel.contar(),
        ProdutoModel.contar({ destaque: true }),
        CategoriaModel.buscarTodas(),
        ProdutoModel.buscarTodos({ limite: 5 }),
      ]);
      res.render('admin/dashboard', {
        titulo: 'Dashboard — Divine Essence Admin',
        adminNome: req.session.adminNome,
        totalProdutos, produtosDestaque,
        totalCategorias: categorias.length,
        ultimosProdutos,
        sucesso: req.flash('success')[0] || null,
        erro: req.flash('error')[0] || null,
      });
    } catch (e) {
      console.error(e);
      CatalogoController.renderizarErro(req, res, { codigo: 500, titulo: 'Erro interno',
        mensagem: 'Erro ao carregar o dashboard.' });
    }
  }

  static async listar(req, res) {
    try {
      // Só strings: ?categoria[]=x chegaria como array no SQL
      const busca = typeof req.query.busca === 'string' ? req.query.busca : '';
      const categoria = typeof req.query.categoria === 'string' ? req.query.categoria : '';
      const [produtos, categorias] = await Promise.all([
        ProdutoModel.buscarTodos({ busca, categoria }),
        CategoriaModel.buscarTodas(),
      ]);
      res.render('admin/produtos/lista', {
        titulo: 'Gerenciar Produtos — Admin',
        adminNome: req.session.adminNome,
        produtos, categorias,
        filtros: { busca: busca || '', categoria: categoria || '' },
        sucesso: req.flash('success')[0] || null,
        erro: req.flash('error')[0] || null,
      });
    } catch (e) {
      console.error(e);
      req.flash('error', 'Erro ao carregar produtos.');
      res.redirect('/admin/dashboard');
    }
  }

  static async novoForm(req, res) {
    try {
      const categorias = await CategoriaModel.buscarTodas();
      res.render('admin/produtos/form', {
        titulo: 'Novo Produto — Admin',
        adminNome: req.session.adminNome,
        produto: null, categorias,
        erro: req.flash('error')[0] || null,
      });
    } catch (e) {
      console.error(e);
      req.flash('error', 'Erro ao carregar o formulário de produto.');
      res.redirect('/admin/produtos');
    }
  }

  static async criar(req, res) {
    try {
      const { nome, descricao, preco, categoria, destaque } = req.body;
      if (!nome || !preco || !categoria) {
        req.flash('error', 'Nome, preço e categoria são obrigatórios.');
        return res.redirect('/admin/produtos/novo');
      }
      const precoValido = validarPreco(preco);
      if (precoValido === null) {
        req.flash('error', 'Preço inválido. Informe um valor maior que zero.');
        return res.redirect('/admin/produtos/novo');
      }
      let imagem = 'placeholder.svg';
      if (req.files?.imagem) imagem = await processarUploadImagem(req.files.imagem);
      try {
        await ProdutoModel.criar({ nome: nome.trim(), descricao: descricao?.trim() || '',
          preco: precoValido, categoria, imagem, destaque: destaque === 'on' });
      } catch (e) {
        await removerImagem(imagem); // evita imagem órfã no Cloudinary
        throw e;
      }
      req.flash('success', `Produto "${nome}" criado com sucesso!`);
      return res.redirect('/admin/produtos');
    } catch (e) {
      console.error(e);
      req.flash('error', mensagemErro(e, 'Não foi possível criar o produto. Tente novamente.'));
      return res.redirect('/admin/produtos/novo');
    }
  }

  static async editarForm(req, res) {
    try {
      const [produto, categorias] = await Promise.all([
        ProdutoModel.buscarPorId(req.params.id),
        CategoriaModel.buscarTodas(),
      ]);
      if (!produto) { req.flash('error', 'Produto não encontrado.'); return res.redirect('/admin/produtos'); }
      res.render('admin/produtos/form', {
        titulo: `Editar: ${produto.nome}`,
        adminNome: req.session.adminNome,
        produto, categorias,
        erro: req.flash('error')[0] || null,
      });
    } catch (e) {
      console.error(e);
      req.flash('error', 'Erro ao carregar produto.'); res.redirect('/admin/produtos');
    }
  }

  static async atualizar(req, res) {
    try {
      const { nome, descricao, preco, categoria, destaque } = req.body;
      const id = req.params.id;
      const produto = await ProdutoModel.buscarPorId(id);
      if (!produto) { req.flash('error', 'Produto não encontrado.'); return res.redirect('/admin/produtos'); }
      if (!nome || !preco || !categoria) {
        req.flash('error', 'Nome, preço e categoria são obrigatórios.');
        return res.redirect(`/admin/produtos/${id}/editar`);
      }
      const precoValido = validarPreco(preco);
      if (precoValido === null) {
        req.flash('error', 'Preço inválido. Informe um valor maior que zero.');
        return res.redirect(`/admin/produtos/${id}/editar`);
      }
      const dados = { nome: nome.trim(), descricao: descricao?.trim() || '',
        preco: precoValido, categoria, destaque: destaque === 'on' };
      if (req.files?.imagem) dados.imagem = await processarUploadImagem(req.files.imagem);
      try {
        await ProdutoModel.atualizar(id, dados);
      } catch (e) {
        if (dados.imagem) await removerImagem(dados.imagem); // descarta o upload novo
        throw e;
      }
      // Só remove a imagem antiga depois que o banco aponta para a nova
      if (dados.imagem && produto.imagem !== dados.imagem) await removerImagem(produto.imagem);
      req.flash('success', `Produto "${nome}" atualizado!`);
      return res.redirect('/admin/produtos');
    } catch (e) {
      console.error(e);
      req.flash('error', mensagemErro(e, 'Não foi possível atualizar o produto. Tente novamente.'));
      return res.redirect(`/admin/produtos/${req.params.id}/editar`);
    }
  }

  static async excluir(req, res) {
    try {
      const produto = await ProdutoModel.buscarPorId(req.params.id);
      if (!produto) { req.flash('error', 'Produto não encontrado.'); return res.redirect('/admin/produtos'); }
      await ProdutoModel.excluir(req.params.id);
      await removerImagem(produto.imagem);
      req.flash('success', `Produto "${produto.nome}" excluído.`);
      return res.redirect('/admin/produtos');
    } catch (e) {
      console.error(e);
      req.flash('error', 'Erro ao excluir produto.');
      return res.redirect('/admin/produtos');
    }
  }
}

module.exports = AdminProdutoController;
