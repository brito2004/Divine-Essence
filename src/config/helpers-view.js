/**
 * Helpers de formatação usados pelas views (públicas e admin).
 *
 * Registrados em app.locals (ver registrarHelpersView): são funções puras,
 * iguais para toda requisição, então não precisam de um middleware por
 * requisição e ficam disponíveis em qualquer render, inclusive na página de
 * erro disparada antes dos middlewares (ex.: JSON malformado).
 *
 * As regras de imgUrl e formatarPreco existem também no navegador em
 * src/public/js/main.js (urlImagem e o preço do criarCard): mantenha os dois
 * em sincronia.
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

// ============================================
// Descrição em markdown simples
// ============================================
// As descrições cadastradas usam um markdown simples: **negrito**, linhas
// iniciadas por "* ", "- " ou "• " como lista e quebras de linha. Os helpers
// abaixo devolvem só DADOS (nunca HTML): a view escapa cada texto com <%= %>.
//
// Regras:
//  - Só **...** vira negrito. "**" sem par fica como texto literal.
//  - *itálico* (um asterisco só) NÃO é interpretado: fica literal.
//  - Linha inteira em negrito (ex.: "**Pirâmide Olfativa:**") vira subtítulo.
//  - Linhas de texto consecutivas formam um parágrafo (quebra simples vira
//    espaço); linha em branco separa parágrafos.

const RE_ITEM_LISTA = /^[*\-•]\s+(.*)$/;
const RE_SUBTITULO = /^\*\*([^*]+?)\*\*(:?)$/;

/** Divide um texto de uma linha em partes [{ texto, negrito }] pelo **negrito**. */
function partesInline(texto) {
  const partes = [];
  const adicionar = (t, negrito) => {
    if (!t) return;
    const ultima = partes[partes.length - 1];
    if (ultima && ultima.negrito === negrito) ultima.texto += t;
    else partes.push({ texto: t, negrito });
  };
  const re = /\*\*(.+?)\*\*/g;
  let inicio = 0, m;
  while ((m = re.exec(texto)) !== null) {
    adicionar(texto.slice(inicio, m.index), false);
    adicionar(m[1], true);
    inicio = re.lastIndex;
  }
  adicionar(texto.slice(inicio), false);
  return partes;
}

/**
 * Converte a descrição em blocos para a view:
 *  { tipo: 'subtitulo', partes } | { tipo: 'paragrafo', partes } |
 *  { tipo: 'lista', itens: [partes, ...] }
 * partes = [{ texto, negrito }]. Texto vazio ou null → [].
 */
function blocosDescricao(texto) {
  if (texto === null || texto === undefined) return [];
  const linhas = String(texto).replace(/\r\n?/g, '\n').split('\n')
    .map(l => l.replace(/[ \t\u00a0]+/g, ' ').trim());

  const blocos = [];
  let paragrafo = null; // linhas acumuladas do parágrafo atual
  let lista = null;     // bloco de lista atual

  const fecharParagrafo = () => {
    if (paragrafo) {
      const partes = partesInline(paragrafo.join(' '));
      if (partes.length) blocos.push({ tipo: 'paragrafo', partes });
    }
    paragrafo = null;
  };
  const fecharLista = () => { lista = null; };

  for (const linha of linhas) {
    if (!linha) { fecharParagrafo(); fecharLista(); continue; }

    const item = RE_ITEM_LISTA.exec(linha);
    if (item) {
      fecharParagrafo();
      const partes = partesInline(item[1]);
      if (!partes.length) continue;
      if (!lista) { lista = { tipo: 'lista', itens: [] }; blocos.push(lista); }
      lista.itens.push(partes);
      continue;
    }

    const subtitulo = RE_SUBTITULO.exec(linha);
    if (subtitulo) {
      fecharParagrafo(); fecharLista();
      blocos.push({ tipo: 'subtitulo', partes: [{ texto: subtitulo[1].trim() + subtitulo[2], negrito: true }] });
      continue;
    }

    fecharLista();
    (paragrafo = paragrafo || []).push(linha);
  }
  fecharParagrafo();
  return blocos;
}

/** Junta as partes num texto só. */
function juntarPartes(partes) {
  return partes.map(p => p.texto).join('');
}

/** Termina a frase com ponto se ela não acabar em pontuação (fim de lista). */
function fecharFrase(texto) {
  return /[.!?:;…]$/.test(texto) ? texto : texto + '.';
}

/**
 * Descrição em texto corrido, sem marcadores (para cards e og:description).
 * Itens de lista são separados por "; " e a lista termina com ".". Com max (inteiro > 0), trunca em até
 * max caracteres, sem cortar palavra no meio, terminando em "…".
 */
function textoSimples(texto, max) {
  const pedacos = blocosDescricao(texto).map(b =>
    b.tipo === 'lista' ? fecharFrase(b.itens.map(juntarPartes).join('; ')) : juntarPartes(b.partes));
  const simples = pedacos.join(' ').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

  const limite = Number(max);
  if (!Number.isInteger(limite) || limite <= 0 || simples.length <= limite) return simples;
  if (limite === 1) return '…';

  let corte = simples.slice(0, limite - 1); // 1 caractere reservado para "…"
  if (simples[limite - 1] !== ' ') {
    const espaco = corte.lastIndexOf(' ');
    if (espaco > 0) corte = corte.slice(0, espaco); // sem cortar palavra (exceto palavra única gigante)
  }
  return corte.replace(/[\s,;:.\-–—]+$/, '') + '…';
}

/** Disponibiliza os helpers para todas as views. */
function registrarHelpersView(app) {
  app.locals.imgUrl = imgUrl;
  app.locals.formatarPreco = formatarPreco;
  app.locals.blocosDescricao = blocosDescricao;
  app.locals.textoSimples = textoSimples;
}

module.exports = { imgUrl, formatarPreco, blocosDescricao, textoSimples, registrarHelpersView };
