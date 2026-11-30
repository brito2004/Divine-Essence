/**
 * Testes de integração dos dados que o backend entrega às views públicas
 * (home, catálogo, menu de categorias e página de erro).
 *
 * Verificam as variáveis passadas ao render (não o HTML), para não depender
 * da marcação das views: res.render é interceptado e o último render fica
 * registrado em `ultimoRender` ({ view, locais }), com app.locals, res.locals
 * e os dados do render já mesclados como o EJS os recebe.
 */
const ambiente = require('./ambiente');
const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

let app;
let ultimoRender = null;

/** Roda fn com console.error silenciado (para os casos de erro proposital). */
async function semLogDeErro(fn) {
  const original = console.error;
  console.error = () => {};
  try { return await fn(); } finally { console.error = original; }
}

before(async () => {
  app = await ambiente.prepararApp();

  const renderOriginal = app.response.render;
  app.response.render = function (view, opcoes, callback) {
    const dados = typeof opcoes === 'function' ? {} : (opcoes || {});
    ultimoRender = { view, locais: { ...this.app.locals, ...this.locals, ...dados } };
    return renderOriginal.call(this, view, opcoes, callback);
  };

  // Setup: 6 produtos, 4 destaques; Cremes e Outros sem produto.
  // +6 destaques novos = 10 destaques, 12 produtos.
  const ProdutoModel = require('../src/models/ProdutoModel');
  for (let i = 1; i <= 6; i++) {
    await ProdutoModel.criar({ nome: `Destaque Novo ${i}`, descricao: `**Novo** ${i}`, preco: 100 + i,
      categoria: 'Perfumes', destaque: true });
  }
});

beforeEach(() => { ultimoRender = null; });

after(async () => {
  assert.deepEqual(ambiente.chamadasCloudinary, [], 'os testes não podem chamar o Cloudinary');
  await ambiente.limparAmbiente();
});

describe('Menu de categorias (categoriasMenu)', () => {
  it('só categorias com produto, por nome, com total numérico', async () => {
    await request(app).get('/catalogo');
    assert.deepEqual(ultimoRender.locais.categoriasMenu, [
      { nome: 'Body Splash', total: 1 },
      { nome: 'Hidratantes', total: 1 },
      { nome: 'Kits', total: 1 },
      { nome: 'Perfumes', total: 9 },
    ]);
  });

  it('se a consulta falhar, a página abre com categoriasMenu vazio', async () => {
    const CategoriaModel = require('../src/models/CategoriaModel');
    const original = CategoriaModel.buscarComProdutos;
    CategoriaModel.buscarComProdutos = async () => { throw new Error('banco fora'); };
    try {
      await semLogDeErro(() => request(app).get('/catalogo').expect(200));
      assert.deepEqual(ultimoRender.locais.categoriasMenu, []);
      assert.deepEqual(ultimoRender.locais.categorias, []);
    } finally {
      CategoriaModel.buscarComProdutos = original;
    }
  });
});

describe('Home', () => {
  it('até 8 destaques, os mais recentes, mais o total e as categorias com produto', async () => {
    await request(app).get('/').expect(200);
    const { view, locais } = ultimoRender;
    assert.equal(view, 'index');
    assert.equal(locais.produtosDestaque.length, 8);
    assert.ok(locais.produtosDestaque.every(p => Number(p.destaque) === 1));
    assert.deepEqual(locais.produtosDestaque.slice(0, 6).map(p => p.nome),
      [6, 5, 4, 3, 2, 1].map(i => `Destaque Novo ${i}`));
    assert.equal(locais.titulo, 'Divine Essence | Fragrâncias marcantes, escolhidas a dedo');
    assert.equal(locais.totalProdutos, 12);
    assert.equal(typeof locais.totalProdutos, 'number');
    assert.deepEqual(locais.categorias, locais.categoriasMenu);
    assert.ok(locais.categorias.every(c => c.total > 0));
  });
});

describe('Catálogo', () => {
  it('categorias só com produto; filtro por categoria vazia mostra estado vazio', async () => {
    await request(app).get('/catalogo?categoria=Cremes').expect(200);
    const { locais } = ultimoRender;
    assert.equal(locais.produtos.length, 0);
    assert.equal(locais.totalResultados, 0);
    assert.equal(locais.filtros.categoria, 'Cremes');
    assert.ok(!locais.categorias.some(c => c.nome === 'Cremes' || c.nome === 'Outros'));
    assert.ok(locais.categorias.every(c => typeof c.total === 'number' && c.total > 0));
  });

  it('a API de busca entrega a descrição sem marcadores markdown', async () => {
    const res = await request(app).get('/api/busca?q=Destaque%20Novo%201').expect(200);
    assert.equal(res.body.produtos[0].descricao, 'Novo 1');
  });
});

describe('Detalhe do produto', () => {
  it('título "{nome} | R$ {preço}"', async () => {
    await request(app).get('/produto/1').expect(200);
    assert.equal(ultimoRender.locais.titulo, 'La Vie Est Belle | R$ 289,90');
  });
});

describe('sitemap.xml', () => {
  it('lista só categorias com produto', async () => {
    const res = await request(app).get('/sitemap.xml').expect(200);
    assert.match(res.text, /catalogo\?categoria=Perfumes/);
    assert.match(res.text, /catalogo\?categoria=Body%20Splash/);
    assert.doesNotMatch(res.text, /categoria=Cremes/);
    assert.doesNotMatch(res.text, /categoria=Outros/);
  });
});

describe('Página de erro', () => {
  it('produto inexistente: 404 com tipoErro "produto" e 4 sugestões recentes', async () => {
    await request(app).get('/produto/999999').expect(404);
    const { view, locais } = ultimoRender;
    assert.equal(view, 'erro');
    assert.equal(locais.codigo, 404);
    assert.equal(locais.tipoErro, 'produto');
    // Sem titulo/mensagem do controller: a view usa o texto padrão do tipoErro
    assert.equal(locais.titulo, undefined);
    assert.equal(locais.mensagem, undefined);
    assert.equal(locais.sugestoes.length, 4);
    assert.equal(locais.sugestoes[0].nome, 'Destaque Novo 6');
    assert.ok(Array.isArray(locais.categoriasMenu) && locais.categoriasMenu.length > 0);
  });

  it('id não numérico também é produto inexistente (sem ir ao banco com texto)', async () => {
    await request(app).get('/produto/abc').expect(404);
    assert.equal(ultimoRender.locais.tipoErro, 'produto');
    await request(app).get('/produto/1.5').expect(404);
    assert.equal(ultimoRender.locais.tipoErro, 'produto');
  });

  it('se as sugestões falharem, renderiza sem elas', async () => {
    const ProdutoModel = require('../src/models/ProdutoModel');
    const original = ProdutoModel.buscarTodos;
    ProdutoModel.buscarTodos = async () => { throw new Error('banco fora'); };
    try {
      await semLogDeErro(() => request(app).get('/produto/999999').expect(404));
      assert.equal(ultimoRender.locais.tipoErro, 'produto');
      assert.deepEqual(ultimoRender.locais.sugestoes, []);
    } finally {
      ProdutoModel.buscarTodos = original;
    }
  });

  it('rota desconhecida: tipoErro "pagina" sem sugestões', async () => {
    await request(app).get('/nao-existe').expect(404);
    const { locais } = ultimoRender;
    assert.equal(locais.tipoErro, 'pagina');
    assert.equal(locais.codigo, 404);
    assert.equal(locais.titulo, undefined);
    assert.equal(locais.mensagem, undefined);
    assert.deepEqual(locais.sugestoes, []);
    assert.ok(locais.categoriasMenu.length > 0);
  });

  it('erro antes dos middlewares (JSON malformado) tem loja, menu e helpers', async () => {
    await semLogDeErro(() => request(app).post('/api/busca')
      .set('Content-Type', 'application/json').send('{"quebrado":').expect(400));
    const { locais } = ultimoRender;
    assert.equal(locais.tipoErro, 'interno');
    assert.equal(locais.codigo, 400);
    assert.deepEqual(locais.sugestoes, []);
    assert.equal(locais.loja.nome, 'Divine Essence');
    assert.equal(typeof locais.urlAbsoluta, 'function');
    assert.ok(Array.isArray(locais.categoriasMenu));
    assert.equal(typeof locais.blocosDescricao, 'function');
    assert.equal(typeof locais.textoSimples, 'function');
  });

  it('erro no dashboard do admin usa a página de erro completa', async () => {
    const agente = request.agent(app);
    const login = await agente.get('/admin/login');
    await agente.post('/admin/login').type('form')
      .send({ email: ambiente.ADMIN.email, senha: ambiente.ADMIN.senha, _csrf: ambiente.extrairCsrf(login.text) })
      .expect(302);
    const ProdutoModel = require('../src/models/ProdutoModel');
    const original = ProdutoModel.contar;
    ProdutoModel.contar = async () => { throw new Error('banco fora'); };
    try {
      const res = await semLogDeErro(() => agente.get('/admin/dashboard').expect(500));
      // A view de erro renderizou de verdade (não o fallback em texto puro)
      assert.match(res.text, /class="pagina-erro-titulo"/);
      const { view, locais } = ultimoRender;
      assert.equal(view, 'erro');
      assert.equal(locais.tipoErro, 'interno');
      assert.equal(locais.codigo, 500);
      assert.equal(locais.mensagem, 'Erro ao carregar o dashboard.');
      assert.deepEqual(locais.sugestoes, []);
    } finally {
      ProdutoModel.contar = original;
    }
  });

  it('erro 500 num controller público: tipoErro "interno"', async () => {
    const ProdutoModel = require('../src/models/ProdutoModel');
    const original = ProdutoModel.contar;
    ProdutoModel.contar = async () => { throw new Error('banco fora'); };
    try {
      const res = await semLogDeErro(() => request(app).get('/').expect(500));
      assert.match(res.text, /class="pagina-erro-titulo"/);
      const { view, locais } = ultimoRender;
      assert.equal(view, 'erro');
      assert.equal(locais.tipoErro, 'interno');
      assert.equal(locais.codigo, 500);
      assert.deepEqual(locais.sugestoes, []);
    } finally {
      ProdutoModel.contar = original;
    }
  });
});
