/**
 * Helpers de formatação usados pelas views (públicas e admin).
 *
 * Registrados em app.locals (ver registrarHelpersView): são funções puras,
 * iguais para toda requisição, então não precisam de um middleware por
 * requisição e ficam disponíveis em qualquer render, inclusive na página de
 * erro disparada antes dos middlewares (ex.: JSON malformado).
 *
 * As mesmas regras existem no navegador em src/public/js/main.js
 * (urlImagem e o preço do criarCard): mantenha os dois em sincronia.
 */

const PLACEHOLDER = 'placeholder.svg';

/**
 * URL pública da imagem de um produto.
 * URLs http(s) (Cloudinary) passam intactas; nomes de arquivo locais ficam
 * em /images/; sem imagem, usa o placeholder.
 */
function imgUrl(imagem) {
  if (imagem && String(imagem).startsWith('http')) return imagem;
  return '/images/' + (imagem || PLACEHOLDER);
}

/**
 * Preço no formato da vitrine, sem o símbolo: 289.9 → "289,90".
 * Sem separador de milhar (1289.9 → "1289,90"), como sempre foi exibido.
 * Number() porque o NUMERIC do PostgreSQL chega como string.
 * O "R$" fica na view, que decide a marcação (<small>R$</small> ou texto).
 */
function formatarPreco(valor) {
  return Number(valor).toFixed(2).replace('.', ',');
}

/** Disponibiliza os helpers para todas as views. */
function registrarHelpersView(app) {
  app.locals.imgUrl = imgUrl;
  app.locals.formatarPreco = formatarPreco;
}

module.exports = { imgUrl, formatarPreco, registrarHelpersView };
