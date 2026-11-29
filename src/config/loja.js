/**
 * Configuração da loja — dados de contato, redes sociais e URL do site.
 *
 * Fonte única para o que aparece nas páginas públicas (rodapé, botão do
 * WhatsApp, Open Graph). Cada valor pode ser sobrescrito por variável de
 * ambiente; os padrões abaixo são os dados de contato atuais da loja.
 * Valores vazios (Instagram, Facebook, endereço) ocultam o item na página.
 */
require('dotenv').config();

/** Lê uma variável de ambiente; se não existir, usa o padrão. Sempre sem espaços nas pontas. */
function lerEnv(nome, padrao = '') {
  const valor = process.env[nome];
  return (valor === undefined ? padrao : valor).trim();
}

/** Lê uma URL de rede social: só aceita http(s); qualquer outra coisa vira vazio (item oculto). */
function lerUrl(nome) {
  const valor = lerEnv(nome);
  if (!valor) return '';
  if (/^https?:\/\//i.test(valor)) return valor;
  console.warn(`⚠️  ${nome} ignorada: use a URL completa (https://...).`);
  return '';
}

const nome = 'Divine Essence';

// WhatsApp no formato internacional, só dígitos (ex.: 5511999999999)
const whatsapp = lerEnv('LOJA_WHATSAPP', '5511966828706').replace(/\D/g, '');

// SITE_URL (opcional): URL pública do site, sem barra no fim. Sem ela, a URL
// base é deduzida de cada requisição (protocolo + host).
const siteUrl = lerEnv('SITE_URL').replace(/\/+$/, '');

const loja = Object.freeze({
  nome,
  slogan: 'Fragrâncias que contam histórias',
  descricao: 'Perfumaria com fragrâncias exclusivas, cremes, hidratantes e body splashes. '
    + 'Veja o catálogo e fale com a gente pelo WhatsApp.',
  whatsapp,
  telefone: lerEnv('LOJA_TELEFONE', '(11) 96682-8706'),
  email: lerEnv('LOJA_EMAIL', 'albanez_25@hotmail.com'),
  instagram: lerUrl('LOJA_INSTAGRAM'),
  facebook: lerUrl('LOJA_FACEBOOK'),
  endereco: lerEnv('LOJA_ENDERECO'),
  // Imagem padrão da prévia de links (og:image) nas páginas sem foto de produto.
  // Recomendado: JPG/PNG 1200x630 (o WhatsApp não exibe SVG na prévia).
  imagemPadrao: lerEnv('LOJA_IMAGEM_OG') || '/images/placeholder.svg',
  siteUrl,

  /** Link wa.me com mensagem opcional (texto codificado com encodeURIComponent). */
  linkWhatsapp(texto = '') {
    if (!whatsapp) return '';
    const base = `https://wa.me/${whatsapp}`;
    return texto ? `${base}?text=${encodeURIComponent(texto)}` : base;
  },
});

/** URL base do site para a requisição: SITE_URL, ou protocolo + host da requisição. */
function urlBase(req) {
  return siteUrl || `${req.protocol}://${req.get('host')}`;
}

/** Converte um caminho relativo em URL absoluta; URLs http(s) passam intactas. */
function urlAbsoluta(base, caminho) {
  if (!caminho) return base + '/';
  if (/^https?:\/\//i.test(caminho)) return caminho;
  return base + (caminho.startsWith('/') ? '' : '/') + caminho;
}

/** Variáveis globais das views: loja, urlBase, urlAtual e o helper urlAbsoluta. */
function middlewareLoja(req, res, next) {
  const base = urlBase(req);
  res.locals.loja = loja;
  res.locals.urlBase = base;
  res.locals.urlAtual = base + req.originalUrl;
  res.locals.urlAbsoluta = (caminho) => urlAbsoluta(base, caminho);
  next();
}

/**
 * Avisos de configuração no boot (não derruba o servidor).
 * Em produção, sem Cloudinary o upload de imagens do painel falha.
 */
function verificarAmbiente() {
  if (process.env.NODE_ENV !== 'production') return;
  const faltando = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']
    .filter(n => !process.env[n]);
  if (faltando.length) {
    console.warn(`⚠️  Variáveis ausentes: ${faltando.join(', ')}. `
      + 'O upload de imagens pelo painel NÃO vai funcionar até defini-las.');
  }
  if (!siteUrl) {
    console.warn('ℹ️  SITE_URL não definida: links absolutos (Open Graph, sitemap) usam o host da requisição.');
  }
  if (!whatsapp) {
    console.warn('⚠️  LOJA_WHATSAPP vazia: o botão "Falar pelo WhatsApp" ficará oculto.');
  }
}

module.exports = { loja, urlBase, urlAbsoluta, middlewareLoja, verificarAmbiente };
