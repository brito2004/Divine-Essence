/**
 * Testes de integração do painel: login com CSRF, proteção CSRF dos POSTs,
 * CRUD de produto (sem upload de imagem) e CRUD de categoria.
 *
 * Rate limit do login: 10 falhas a cada 15 min por IP, contado por processo.
 * Este arquivo provoca só 1 falha de senha (o POST sem _csrf é barrado antes do limite).
 */
const ambiente = require('./ambiente');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { ADMIN, extrairCsrf } = ambiente;
let app;

before(async () => {
  app = await ambiente.prepararApp();
});

after(async () => {
  assert.deepEqual(ambiente.chamadasCloudinary, [], 'os testes não podem chamar o Cloudinary');
  await ambiente.limparAmbiente();
});

/** Abre a página de login num agente novo (cookie de sessão próprio) e devolve agente + token. */
async function novaSessao() {
  const agente = request.agent(app);
  const res = await agente.get('/admin/login').expect(200);
  return { agente, csrf: extrairCsrf(res.text) };
}

/** Agente já autenticado e o token CSRF da sessão logada. */
async function sessaoLogada() {
  const { agente, csrf } = await novaSessao();
  await agente.post('/admin/login').type('form')
    .send({ _csrf: csrf, email: ADMIN.email, senha: ADMIN.senha })
    .expect(302).expect('Location', '/admin/dashboard');
  // O login regenera a sessão (e o token CSRF): lê o token novo numa página do painel
  const painel = await agente.get('/admin/produtos/novo').expect(200);
  return { agente, csrf: extrairCsrf(painel.text) };
}

/** Busca um produto pelo nome exato via API pública. */
async function produtoPorNome(nome) {
  const res = await request(app).get('/api/busca').query({ q: nome }).expect(200);
  return res.body.produtos.find(p => p.nome === nome);
}

describe('Login e CSRF', () => {
  it('redireciona para o login quem não está autenticado', async () => {
    await request(app).get('/admin/dashboard').expect(302).expect('Location', '/admin/login');
    await request(app).get('/admin/produtos').expect(302).expect('Location', '/admin/login');
  });

  it('recusa login sem token CSRF', async () => {
    const { agente } = await novaSessao();
    await agente.post('/admin/login').type('form')
      .send({ email: ADMIN.email, senha: ADMIN.senha })
      .expect(302).expect('Location', '/admin/login');
    await agente.get('/admin/dashboard').expect(302).expect('Location', '/admin/login');
    const login = await agente.get('/admin/login').expect(200);
    assert.match(login.text, /Sessão expirada ou requisição inválida/);
  });

  it('recusa senha errada', async () => {
    const { agente, csrf } = await novaSessao();
    await agente.post('/admin/login').type('form')
      .send({ _csrf: csrf, email: ADMIN.email, senha: 'senha-errada' })
      .expect(302).expect('Location', '/admin/login');
    const login = await agente.get('/admin/login').expect(200);
    assert.match(login.text, /Email ou senha incorretos/);
    await agente.get('/admin/dashboard').expect(302).expect('Location', '/admin/login');
  });

  it('faz login com CSRF válido e abre o dashboard', async () => {
    const { agente, csrf } = await novaSessao();
    await agente.post('/admin/login').type('form')
      .send({ _csrf: csrf, email: ADMIN.email, senha: ADMIN.senha })
      .expect(302).expect('Location', '/admin/dashboard');
    const painel = await agente.get('/admin/dashboard').expect(200);
    assert.match(painel.text, /Bem-vindo/);
    // Já logado, /admin/login volta para o dashboard
    await agente.get('/admin/login').expect(302).expect('Location', '/admin/dashboard');
  });

  it('faz logout', async () => {
    const { agente, csrf } = await sessaoLogada();
    await agente.post('/admin/logout').type('form').send({ _csrf: csrf })
      .expect(302).expect('Location', '/admin/login');
    await agente.get('/admin/dashboard').expect(302).expect('Location', '/admin/login');
  });
});

describe('CRUD de produto', () => {
  it('recusa POST sem _csrf mesmo logado', async () => {
    const { agente } = await sessaoLogada();
    await agente.post('/admin/produtos/novo').type('form')
      .send({ nome: 'Sem Token', preco: '10', categoria: 'Perfumes' })
      .expect(302).expect('Location', '/admin/dashboard');
    assert.equal(await produtoPorNome('Sem Token'), undefined);
  });

  it('valida preço e campos obrigatórios', async () => {
    const { agente, csrf } = await sessaoLogada();
    await agente.post('/admin/produtos/novo').type('form')
      .send({ _csrf: csrf, nome: 'Preço Ruim', preco: '1e3', categoria: 'Perfumes' })
      .expect(302).expect('Location', '/admin/produtos/novo');
    const form = await agente.get('/admin/produtos/novo').expect(200);
    assert.match(form.text, /Preço inválido/);

    await agente.post('/admin/produtos/novo').type('form')
      .send({ _csrf: csrf, nome: '', preco: '10', categoria: 'Perfumes' })
      .expect(302).expect('Location', '/admin/produtos/novo');
    assert.equal(await produtoPorNome('Preço Ruim'), undefined);
  });

  it('cria, edita e exclui um produto', async () => {
    const { agente, csrf } = await sessaoLogada();

    // Criar (sem imagem: usa o placeholder e não chama o Cloudinary)
    await agente.post('/admin/produtos/novo').type('form')
      .send({ _csrf: csrf, nome: 'Perfume de Teste', descricao: 'Criado pelo teste',
        preco: '99,90', categoria: 'Perfumes', destaque: 'on' })
      .expect(302).expect('Location', '/admin/produtos');
    const lista = await agente.get('/admin/produtos').expect(200);
    assert.match(lista.text, /Perfume de Teste/);
    assert.match(lista.text, /R\$ 99,90/);

    const criado = await produtoPorNome('Perfume de Teste');
    assert.ok(criado, 'produto criado não aparece na busca');
    assert.equal(criado.preco, 99.9);
    assert.equal(criado.destaque, true);
    assert.equal(criado.imagem, 'placeholder.svg');

    // Editar: formulário traz os dados; POST altera nome, preço e destaque
    const form = await agente.get(`/admin/produtos/${criado.id}/editar`).expect(200);
    assert.match(form.text, /value="99\.90"/);
    await agente.post(`/admin/produtos/${criado.id}/editar`).type('form')
      .send({ _csrf: csrf, nome: 'Perfume Editado', descricao: 'Editado pelo teste',
        preco: '123.45', categoria: 'Kits' })
      .expect(302).expect('Location', '/admin/produtos');
    const pagina = await request(app).get(`/produto/${criado.id}`).expect(200);
    assert.match(pagina.text, /Perfume Editado/);
    assert.match(pagina.text, /<small>R\$<\/small> 123,45/);
    const editado = await produtoPorNome('Perfume Editado');
    assert.equal(editado.categoria, 'Kits');
    assert.equal(editado.destaque, false);

    // Excluir
    await agente.post(`/admin/produtos/${criado.id}/excluir`).type('form').send({ _csrf: csrf })
      .expect(302).expect('Location', '/admin/produtos');
    await request(app).get(`/produto/${criado.id}`).expect(404);
  });

  it('editar produto inexistente volta para a lista', async () => {
    const { agente } = await sessaoLogada();
    await agente.get('/admin/produtos/999999/editar').expect(302).expect('Location', '/admin/produtos');
  });
});

describe('CRUD de categoria', () => {
  it('cria, recusa duplicada, renomeia (levando os produtos) e exclui', async () => {
    const { agente, csrf } = await sessaoLogada();
    const CategoriaModel = require('../src/models/CategoriaModel');

    // Criar
    await agente.post('/admin/categorias/nova').type('form')
      .send({ _csrf: csrf, nome: 'Velas', descricao: 'Velas aromáticas' })
      .expect(302).expect('Location', '/admin/categorias');
    let lista = await agente.get('/admin/categorias').expect(200);
    assert.match(lista.text, /Velas/);
    const velas = await CategoriaModel.buscarPorNome('Velas');
    assert.ok(velas);

    // Duplicada
    await agente.post('/admin/categorias/nova').type('form')
      .send({ _csrf: csrf, nome: 'Velas' })
      .expect(302).expect('Location', '/admin/categorias');
    lista = await agente.get('/admin/categorias').expect(200);
    assert.match(lista.text, /Categoria já existe/);

    // Produto na categoria, para testar o rename e o bloqueio da exclusão
    await agente.post('/admin/produtos/novo').type('form')
      .send({ _csrf: csrf, nome: 'Vela de Teste', preco: '20', categoria: 'Velas' })
      .expect(302).expect('Location', '/admin/produtos');

    // Renomear: o produto acompanha
    await agente.post(`/admin/categorias/${velas.id}/editar`).type('form')
      .send({ _csrf: csrf, nome: 'Velas Aromáticas', descricao: 'Nova descrição' })
      .expect(302).expect('Location', '/admin/categorias');
    const vela = await produtoPorNome('Vela de Teste');
    assert.equal(vela.categoria, 'Velas Aromáticas');

    // Excluir com produto vinculado: recusado
    await agente.post(`/admin/categorias/${velas.id}/excluir`).type('form').send({ _csrf: csrf })
      .expect(302).expect('Location', '/admin/categorias');
    lista = await agente.get('/admin/categorias').expect(200);
    assert.match(lista.text, /Não é possível excluir: 1 produto/);

    // Sem produtos, exclui
    await agente.post(`/admin/produtos/${vela.id}/excluir`).type('form').send({ _csrf: csrf }).expect(302);
    await agente.post(`/admin/categorias/${velas.id}/excluir`).type('form').send({ _csrf: csrf })
      .expect(302).expect('Location', '/admin/categorias');
    assert.ok(!(await CategoriaModel.buscarPorId(velas.id)), 'categoria não foi excluída');
  });

  it('recusa renomear para um nome já usado', async () => {
    const { agente, csrf } = await sessaoLogada();
    const CategoriaModel = require('../src/models/CategoriaModel');
    const outros = await CategoriaModel.buscarPorNome('Outros');
    await agente.post(`/admin/categorias/${outros.id}/editar`).type('form')
      .send({ _csrf: csrf, nome: 'Perfumes' })
      .expect(302).expect('Location', '/admin/categorias');
    const lista = await agente.get('/admin/categorias').expect(200);
    assert.match(lista.text, /Já existe uma categoria chamada/);
    assert.ok(await CategoriaModel.buscarPorNome('Outros'));
  });

  it('recusa POST de categoria sem _csrf', async () => {
    const { agente } = await sessaoLogada();
    await agente.post('/admin/categorias/nova').type('form').send({ nome: 'Sem Token' })
      .expect(302).expect('Location', '/admin/dashboard');
    const CategoriaModel = require('../src/models/CategoriaModel');
    assert.ok(!(await CategoriaModel.buscarPorNome('Sem Token')));
  });
});
