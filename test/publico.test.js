/**
 * Testes de integração das páginas públicas e da API de busca.
 */
const ambiente = require('./ambiente');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { contar } = ambiente;
let app;

// Produtos extras para paginação (12 por página) e para os casos de borda
async function semearProdutos() {
  const ProdutoModel = require('../src/models/ProdutoModel');
  for (let i = 1; i <= 10; i++) {
    await ProdutoModel.criar({ nome: `Splash Teste ${i}`, descricao: 'Água perfumada de teste', preco: 10 + i,
      categoria: 'Body Splash', destaque: false });
  }
  await ProdutoModel.criar({ nome: '<script>alert(1)</script>', descricao: 'Nome com HTML', preco: 1289.9,
    categoria: 'Outros', destaque: false });
}

before(async () => {
  app = await ambiente.prepararApp();
  await semearProdutos(); // total: 6 do setup + 11 = 17
});

after(async () => {
  assert.deepEqual(ambiente.chamadasCloudinary, [], 'os testes não podem chamar o Cloudinary');
  await ambiente.limparAmbiente();
});

describe('Home', () => {
  it('mostra os produtos em destaque com o card padrão', async () => {
    const res = await request(app).get('/').expect(200).expect('Content-Type', /html/);
    assert.match(res.text, /Produtos em Destaque/);
    // 4 destaques no setup, todos com selo e classes de animação
    assert.equal(contar(res.text, '<article class="card-produto animado delay-'), 4);
    assert.equal(contar(res.text, 'card-produto-badge'), 4);
    assert.match(res.text, /<small>R\$<\/small> 289,90/);
  });

  it('envia CSP sem unsafe-inline em script-src', async () => {
    const res = await request(app).get('/').expect(200);
    const csp = res.headers['content-security-policy'];
    const scriptSrc = csp.split(';').find(d => d.trim().startsWith('script-src'));
    assert.ok(scriptSrc, 'CSP sem script-src');
    assert.doesNotMatch(scriptSrc, /unsafe-inline/);
  });
});

describe('Catálogo', () => {
  it('pagina 12 produtos por página', async () => {
    const p1 = await request(app).get('/catalogo').expect(200);
    assert.equal(contar(p1.text, '<article class="card-produto animado"'), 12);
    assert.match(p1.text, /<strong>17<\/strong> produtos/);
    assert.match(p1.text, /aria-label="Paginação"/);

    const p2 = await request(app).get('/catalogo?pagina=2').expect(200);
    assert.equal(contar(p2.text, '<article class="card-produto animado"'), 5);
    assert.match(p2.text, /aria-current="page" aria-label="Página 2"/);
  });

  it('página além da última mostra a última; página inválida mostra a primeira', async () => {
    const alem = await request(app).get('/catalogo?pagina=99').expect(200);
    assert.equal(contar(alem.text, '<article class="card-produto animado"'), 5);
    const invalida = await request(app).get('/catalogo?pagina=abc').expect(200);
    assert.equal(contar(invalida.text, '<article class="card-produto animado"'), 12);
  });

  it('filtra por categoria', async () => {
    const res = await request(app).get('/catalogo?categoria=Kits').expect(200);
    assert.equal(contar(res.text, '<article class="card-produto animado"'), 1);
    assert.match(res.text, /Kit Presente Essencial/);
    assert.doesNotMatch(res.text, /Velvet Rose/);
  });

  it('filtra só destaques, todos com selo', async () => {
    const res = await request(app).get('/catalogo?destaque=1').expect(200);
    assert.equal(contar(res.text, '<article class="card-produto animado"'), 4);
    assert.equal(contar(res.text, 'card-produto-badge'), 4);
  });

  it('busca no catálogo sem diferenciar maiúsculas', async () => {
    const res = await request(app).get('/catalogo?busca=VELVET').expect(200);
    assert.equal(contar(res.text, '<article class="card-produto animado"'), 1);
    assert.match(res.text, /Velvet Rose/);
  });

  it('escapa dados do banco no HTML', async () => {
    const res = await request(app).get('/catalogo?categoria=Outros').expect(200);
    assert.match(res.text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(res.text, /<script>alert\(1\)<\/script>/);
    assert.match(res.text, /1289,90/); // sem separador de milhar, como sempre foi
  });

  it('ignora parâmetros em formato de array', async () => {
    await request(app).get('/catalogo?categoria[]=Kits&busca[]=x').expect(200);
  });
});

describe('API /api/busca', () => {
  it('segue o contrato fixo da resposta', async () => {
    const res = await request(app).get('/api/busca?q=rose').expect(200).expect('Content-Type', /json/);
    const corpo = res.body;
    assert.deepEqual(Object.keys(corpo).sort(),
      ['pagina', 'porPagina', 'produtos', 'sucesso', 'total', 'totalPaginas']);
    assert.equal(corpo.sucesso, true);
    assert.equal(corpo.pagina, 1);
    assert.equal(corpo.porPagina, 12);
    assert.ok(corpo.total >= 1);
    for (const p of corpo.produtos) {
      assert.deepEqual(Object.keys(p).sort(),
        ['categoria', 'descricao', 'destaque', 'id', 'imagem', 'nome', 'preco']);
      assert.equal(typeof p.preco, 'number');
      assert.equal(typeof p.destaque, 'boolean');
      assert.ok(p.descricao.length <= 100);
    }
  });

  it('busca sem diferenciar maiúsculas', async () => {
    const minusculas = await request(app).get('/api/busca?q=velvet').expect(200);
    const maiusculas = await request(app).get('/api/busca?q=VELVET').expect(200);
    assert.equal(minusculas.body.total, 1);
    assert.deepEqual(maiusculas.body, minusculas.body);
    assert.equal(minusculas.body.produtos[0].nome, 'Velvet Rose');
  });

  it('pagina e filtra por categoria e destaque', async () => {
    const p2 = await request(app).get('/api/busca?pagina=2').expect(200);
    assert.equal(p2.body.total, 17);
    assert.equal(p2.body.totalPaginas, 2);
    assert.equal(p2.body.pagina, 2);
    assert.equal(p2.body.produtos.length, 5);

    const splash = await request(app).get('/api/busca?categoria=Body%20Splash').expect(200);
    assert.equal(splash.body.total, 11);
    assert.ok(splash.body.produtos.every(p => p.categoria === 'Body Splash'));

    const destaques = await request(app).get('/api/busca?destaque=1').expect(200);
    assert.equal(destaques.body.total, 4);
    assert.ok(destaques.body.produtos.every(p => p.destaque === true));
  });

  it('retorna lista vazia quando nada casa', async () => {
    const res = await request(app).get('/api/busca?q=nada-casa-com-isso').expect(200);
    assert.equal(res.body.total, 0);
    assert.deepEqual(res.body.produtos, []);
  });
});

describe('Detalhe do produto', () => {
  it('mostra preço, imagem, Open Graph e relacionados sem descrição', async () => {
    const res = await request(app).get('/produto/1').expect(200);
    assert.match(res.text, /<h1 class="produto-info-nome">La Vie Est Belle<\/h1>/);
    assert.match(res.text, /<small>R\$<\/small> 289,90/);
    assert.match(res.text, /src="\/images\/placeholder\.svg"/);
    assert.match(res.text, /property="og:type" content="product"/);
    // Relacionados (outros Perfumes): card sem animação, sem selo e sem descrição
    assert.ok(contar(res.text, '<article class="card-produto">') >= 1);
    assert.equal(contar(res.text, 'card-produto-badge'), 0);
    assert.equal(contar(res.text, 'card-produto-descricao'), 0);
  });

  it('responde 404 para produto inexistente ou id inválido', async () => {
    const inexistente = await request(app).get('/produto/999999').expect(404);
    assert.match(inexistente.text, /Produto não encontrado/);
    await request(app).get('/produto/abc').expect(404);
  });

  it('responde 404 para rota desconhecida', async () => {
    const res = await request(app).get('/nao-existe').expect(404);
    assert.match(res.text, /Página não encontrada/);
  });
});
