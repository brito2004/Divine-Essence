/**
 * Rotas Públicas — Catálogo
 */

const express = require('express');
const router = express.Router();
const CatalogoController = require('../controllers/CatalogoController');
const ProdutoModel = require('../models/ProdutoModel');
const CategoriaModel = require('../models/CategoriaModel');
const { urlBase } = require('../config/loja');

/** Escapa texto para uso dentro de XML. */
function escaparXml(texto) {
  return String(texto).replace(/[<>&'"]/g, c =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

/** Data AAAA-MM-DD para <lastmod>: aceita Date (PG) ou texto 'AAAA-MM-DD HH:MM:SS' (SQLite). */
function dataSitemap(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return isNaN(valor) ? null : valor.toISOString().slice(0, 10);
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(valor));
  return m ? m[1] : null;
}

// Páginas com header/rodapé: categorias com produto em res.locals.categoriasMenu
const comMenu = CatalogoController.carregarCategoriasMenu;

// Página inicial
router.get('/', comMenu, CatalogoController.index);

// Catálogo de produtos
router.get('/catalogo', comMenu, CatalogoController.catalogo);

// Detalhe do produto
router.get('/produto/:id', comMenu, CatalogoController.detalheProduto);

// API de busca em tempo real (AJAX)
router.get('/api/busca', CatalogoController.buscaAjax);

// Navegadores pedem /favicon.ico por padrão (inclusive no painel)
router.get('/favicon.ico', (req, res) => res.redirect(301, '/favicon.svg'));

// robots.txt: painel e API fora dos buscadores; aponta para o sitemap
router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send([
    'User-agent: *',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    `Sitemap: ${urlBase(req)}/sitemap.xml`,
    '',
  ].join('\n'));
});

// sitemap.xml dinâmico: home, catálogo, categorias e todos os produtos
router.get('/sitemap.xml', async (req, res) => {
  try {
    const [produtos, categorias] = await Promise.all([
      ProdutoModel.buscarTodos({}),
      CategoriaModel.buscarComProdutos(), // categorias vazias ficam fora do sitemap
    ]);
    const base = urlBase(req);
    const urls = [
      { loc: `${base}/` },
      { loc: `${base}/catalogo` },
      ...categorias.map(c => ({ loc: `${base}/catalogo?categoria=${encodeURIComponent(c.nome)}` })),
      ...produtos.map(p => ({ loc: `${base}/produto/${p.id}`, lastmod: dataSitemap(p.updated_at) })),
    ];
    const corpo = urls.map(u => '  <url>\n'
      + `    <loc>${escaparXml(u.loc)}</loc>\n`
      + (u.lastmod ? `    <lastmod>${u.lastmod}</lastmod>\n` : '')
      + '  </url>').join('\n');
    res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + corpo + '\n</urlset>\n');
  } catch (e) {
    console.error('Erro ao gerar sitemap:', e);
    res.status(500).type('text/plain').send('Erro ao gerar o sitemap.');
  }
});

module.exports = router;
