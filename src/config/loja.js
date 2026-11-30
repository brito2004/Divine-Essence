/**
 * Configuração da loja — dados de contato, redes sociais e URL do site.
 *
 * Fonte única para o que aparece nas páginas públicas (rodapé, botão do
 * WhatsApp, Open Graph). Cada valor pode ser sobrescrito por variável de
 * ambiente; os padrões abaixo são os dados de contato atuais da loja.
 * Valores vazios (Instagram, Facebook, endereço) ocultam o item na página.
 */
require('dotenv').config();
const { formatarPreco } = require('./helpers-view');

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

const telefone = lerEnv('LOJA_TELEFONE', '(11) 96682-8706');

/**
 * Número para o link tel:. Se o telefone exibido for o mesmo número do
 * WhatsApp (sem o código do país), usa a forma internacional (+55...),
 * que funciona de qualquer DDD; senão, usa os dígitos como estão.
 */
function telefoneParaLink(texto) {
  const digitos = texto.replace(/\D/g, '');
  if (!digitos) return '';
  if (whatsapp && whatsapp.endsWith(digitos)) return '+' + whatsapp;
  if (texto.trim().startsWith('+')) return '+' + digitos;
  return digitos;
}

const loja = Object.freeze({
  nome,
  slogan: 'Fragrâncias escolhidas a dedo',
  descricao: 'Perfumes, body splashes, cremes e hidratantes escolhidos a dedo. '
    + 'Veja o catálogo e fale com a gente pelo WhatsApp.',
  whatsapp,
  telefone,
  telefoneLink: telefoneParaLink(telefone),
  email: lerEnv('LOJA_EMAIL', 'albanez_25@hotmail.com'),
  instagram: lerUrl('LOJA_INSTAGRAM'),
  facebook: lerUrl('LOJA_FACEBOOK'),
  endereco: lerEnv('LOJA_ENDERECO'),
  // Imagem padrão da prévia de links (og:image) nas páginas sem foto de produto.
  // Recomendado: JPG/PNG 1200x630 (o WhatsApp não exibe SVG na prévia).
  imagemPadrao: lerEnv('LOJA_IMAGEM_OG') || '/images/placeholder.svg',
  siteUrl,
  // Formas de pagamento exibidas na vitrine (ex.: "Pix e cartão"). Vazio oculta o bloco.
  pagamento: lerEnv('LOJA_PAGAMENTO', 'Pix e cartão'),

  /** Link wa.me com mensagem opcional (texto codificado com encodeURIComponent). */
  linkWhatsapp(texto = '') {
    if (!whatsapp) return '';
    const base = `https://wa.me/${whatsapp}`;
    return texto ? `${base}?text=${encodeURIComponent(texto)}` : base;
  },

  // Mensagens prontas do WhatsApp. Todas viram link por linkWhatsapp (texto
  // codificado); devolvem '' quando não há número configurado.

  /** Pedido de produto: nome, preço, pergunta de disponibilidade e link da página. */
  whatsappProduto(produto, url = '') {
    const texto = `Olá! Tenho interesse no ${produto.nome} (R$ ${formatarPreco(produto.preco)}). `
      + 'Ainda está disponível?' + (url ? `
${url}` : '');
    return loja.linkWhatsapp(texto);
  },

  /** Ajuda para escolher (home, header e rodapé). */
  whatsappAjuda() {
    return loja.linkWhatsapp(`Olá! Vim pelo site da ${nome} e quero ajuda para escolher um perfume.`);
  },

  /** Busca sem resultado no catálogo. */
  whatsappBusca(termo = '') {
    const procura = String(termo).trim().slice(0, 80);
    return loja.linkWhatsapp(procura
      ? `Olá! Procurei por "${procura}" no site da ${nome} e não encontrei. Vocês têm algo assim?`
      : `Olá! Não encontrei o que procurava no site da ${nome}. Podem me ajudar?`);
  },

  /** Produto que não existe mais (404 de produto). */
  whatsappProdutoIndisponivel() {
    return loja.linkWhatsapp(`Olá! Tentei abrir um produto no site da ${nome}, mas ele não está mais lá. `
      + 'Podem me indicar algo parecido?');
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
