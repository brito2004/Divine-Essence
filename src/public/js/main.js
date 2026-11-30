/**
 * Divine Essence — JavaScript Principal
 * Interações do catálogo público
 *
 * Regras: nada de innerHTML com dados (cards montados com createElement/textContent)
 * e nenhum handler inline nas views (tudo via addEventListener).
 */

const PLACEHOLDER_IMAGEM = '/images/placeholder.svg';

// Rolagem suave só quando o usuário não pediu movimento reduzido
function comportamentoRolagem() {
  const reduzir = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduzir ? 'auto' : 'smooth';
}

// ============================================
// Fallback de imagem (substitui os onerror inline)
// Captura o "error" de qualquer <img> (o evento não borbulha, por isso a fase de
// captura) e troca para o placeholder uma única vez, evitando loop.
// ============================================
function usarPlaceholder(img) {
  if (img.dataset.fallback || !img.getAttribute('src')) return;
  img.dataset.fallback = '1';
  img.src = PLACEHOLDER_IMAGEM;
}

document.addEventListener('error', (e) => {
  if (e.target instanceof HTMLImageElement) usarPlaceholder(e.target);
}, true);

document.addEventListener('DOMContentLoaded', () => {
  // Imagens que já falharam antes deste script carregar
  Array.from(document.images).forEach((img) => {
    if (img.complete && img.naturalWidth === 0) usarPlaceholder(img);
  });

  // ============================================
  // Menu mobile
  // ============================================
  const toggle = document.getElementById('navToggle');
  const navLinks = document.getElementById('navLinks');

  if (toggle && navLinks) {
    const definirMenu = (aberto) => {
      navLinks.classList.toggle('aberto', aberto);
      toggle.setAttribute('aria-expanded', aberto ? 'true' : 'false');
    };
    toggle.addEventListener('click', () => {
      definirMenu(!navLinks.classList.contains('aberto'));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navLinks.classList.contains('aberto')) {
        definirMenu(false);
        toggle.focus();
      }
    });
  }

  // A busca do header é um <form method="GET" action="/catalogo">: navega só no
  // Enter, sem JS (nenhuma recarga enquanto digita).

  iniciarCatalogo();

  // O ícone de busca do header (celular) aponta para /catalogo#buscaCatalogo:
  // ao chegar (ou se já estiver no catálogo), põe o foco no campo.
  focarBuscaPeloHash();
  window.addEventListener('hashchange', focarBuscaPeloHash);

  // ============================================
  // Smooth scroll para âncoras
  // ============================================
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', (e) => {
      const href = link.getAttribute('href');
      if (href.length < 2) return;
      let alvo;
      try { alvo = document.querySelector(href); } catch { return; }
      if (alvo) {
        e.preventDefault();
        alvo.scrollIntoView({ behavior: comportamentoRolagem(), block: 'start' });
        if (alvo.id === 'buscaCatalogo') alvo.focus({ preventScroll: true });
      }
    });
  });
});

function focarBuscaPeloHash() {
  if (window.location.hash !== '#buscaCatalogo') return;
  const campo = document.getElementById('buscaCatalogo');
  if (campo) campo.focus();
}

// ============================================
// Catálogo: filtros e paginação sem recarregar (via /api/busca)
// Sem JS, o formulário e os links funcionam por GET normal.
// ============================================
function iniciarCatalogo() {
  const raiz = document.getElementById('catalogo');
  const form = document.getElementById('formCatalogo');
  const grid = document.getElementById('gridProdutos');
  if (!raiz || !form || !grid || !window.fetch || !window.history.replaceState) return;

  const inputBusca = document.getElementById('buscaCatalogo');
  const campoCategoria = document.getElementById('filtroCategoria');
  const seletorOrdem = document.getElementById('filtroOrdemSelect');
  const botaoEnviar = document.getElementById('filtroEnviar');
  const titulo = document.getElementById('catalogoTitulo');
  const total = document.getElementById('catalogoTotal');
  const filtrosAtivos = document.getElementById('filtrosAtivos');
  const aviso = document.getElementById('catalogoAviso');
  const paginacaoWrap = document.getElementById('paginacaoWrap');
  const ajuda = document.getElementById('catalogoAjuda');
  // Link do WhatsApp pronto (montado no servidor, mensagem genérica)
  const whatsappUrl = raiz.dataset.whatsappUrl || '';

  // Com JS, ordena ao mudar: o botão "Aplicar" é desnecessário
  if (botaoEnviar) botaoEnviar.hidden = true;

  let estado = {
    busca: raiz.dataset.busca || '',
    categoria: raiz.dataset.categoria || 'todas',
    ordem: raiz.dataset.ordem || '',
    destaque: raiz.dataset.destaque === '1',
    pagina: Number(raiz.dataset.pagina) || 1,
  };

  let numeroRequisicao = 0;
  let controlador = null;
  let timeoutBusca = null;

  // ---------- URLs ----------
  // Mesma ordem de parâmetros que urlCatalogo() do catalogo.ejs
  function parametros(e, nomeBusca) {
    const p = new URLSearchParams();
    if (e.busca) p.set(nomeBusca, e.busca);
    if (e.categoria && e.categoria !== 'todas') p.set('categoria', e.categoria);
    if (e.ordem) p.set('ordem', e.ordem);
    if (e.destaque) p.set('destaque', '1');
    if (e.pagina > 1) p.set('pagina', String(e.pagina));
    return p.toString();
  }

  function urlDoEstado(e) {
    const qs = parametros(e, 'busca');
    return '/catalogo' + (qs ? '?' + qs : '');
  }

  function estadoDaUrl(href) {
    const url = new URL(href, window.location.origin);
    const p = url.searchParams;
    const pagina = parseInt(p.get('pagina'), 10);
    return {
      busca: (p.get('busca') || '').trim(),
      categoria: p.get('categoria') || 'todas',
      ordem: p.get('ordem') || '',
      destaque: p.get('destaque') === '1',
      pagina: pagina >= 1 ? pagina : 1,
    };
  }

  // Novo estado a partir do atual + mudanças (volta à página 1). A busca vem do
  // campo, para não descartar o que o usuário está digitando (debounce pendente).
  function comMudancas(mudancas) {
    const busca = inputBusca ? inputBusca.value.trim() : estado.busca;
    return Object.assign({}, estado, { busca, pagina: 1 }, mudancas);
  }

  // Mesma regra de tituloCatalogo do catalogo.ejs
  function tituloDoEstado(e) {
    if (e.categoria !== 'todas') return e.categoria;
    return e.destaque ? 'Em destaque' : 'Catálogo';
  }

  // ---------- Busca ----------
  function buscar(novoEstado, opcoes = {}) {
    clearTimeout(timeoutBusca);
    estado = novoEstado;
    sincronizarFormulario();

    // Ignora respostas antigas: aborta a anterior e confere o número da requisição
    if (controlador) controlador.abort();
    controlador = window.AbortController ? new AbortController() : null;
    const minhaRequisicao = ++numeroRequisicao;

    grid.setAttribute('aria-busy', 'true');
    grid.classList.add('carregando');

    fetch('/api/busca?' + parametros(estado, 'q'), {
      headers: { Accept: 'application/json' },
      signal: controlador ? controlador.signal : undefined,
    })
      .then((resp) => resp.json().then((dados) => {
        if (!resp.ok || !dados || !dados.sucesso) throw new Error('Resposta inválida');
        return dados;
      }))
      .then((dados) => {
        if (minhaRequisicao !== numeroRequisicao) return;
        estado.pagina = Number(dados.pagina) || 1;
        window.history.replaceState(null, '', urlDoEstado(estado));
        esconderAviso();
        const produtos = Array.isArray(dados.produtos) ? dados.produtos : [];
        renderizarTotal(Number(dados.total) || 0);
        renderizarFiltrosAtivos();
        renderizarProdutos(produtos);
        renderizarPaginacao(estado.pagina, Number(dados.totalPaginas) || 1);
        if (ajuda) ajuda.hidden = produtos.length === 0;
        if (opcoes.rolar) {
          grid.scrollIntoView({ behavior: comportamentoRolagem(), block: 'start' });
          grid.focus({ preventScroll: true });
        }
      })
      .catch((erro) => {
        if (erro && erro.name === 'AbortError') return;
        if (minhaRequisicao !== numeroRequisicao) return;
        mostrarAviso('Não foi possível atualizar os produtos. Verifique sua conexão e tente novamente.');
      })
      .finally(() => {
        if (minhaRequisicao !== numeroRequisicao) return;
        grid.removeAttribute('aria-busy');
        grid.classList.remove('carregando');
      });
  }

  // ---------- Eventos ----------
  if (inputBusca) {
    inputBusca.addEventListener('input', () => {
      clearTimeout(timeoutBusca);
      timeoutBusca = setTimeout(() => {
        const termo = inputBusca.value.trim();
        if (termo !== estado.busca) buscar(comMudancas({ busca: termo }));
      }, 300);
    });
  }

  if (seletorOrdem) {
    seletorOrdem.addEventListener('change', () => {
      buscar(comMudancas({ ordem: seletorOrdem.value }));
    });
  }

  // Enter no campo de busca: busca imediata, sem recarregar
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    buscar(comMudancas({ busca: inputBusca ? inputBusca.value.trim() : estado.busca }));
  });

  // Links internos do catálogo (chips, filtros ativos, paginação, "Ver todos"):
  // o href real é a fonte do novo estado, então sem JS eles funcionam igual.
  raiz.addEventListener('click', (e) => {
    const link = e.target.closest('a[href]');
    if (!link || !raiz.contains(link)) return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = new URL(link.href, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname !== '/catalogo') return;
    e.preventDefault();
    const novoEstado = estadoDaUrl(url.href);
    // Chip ou paginação clicados com digitação pendente: mantém o termo que está no campo.
    // Na paginação, um termo novo muda o resultado, então volta para a página 1.
    const ehPaginacao = !!link.closest('.paginacao');
    const digitado = inputBusca ? inputBusca.value.trim() : estado.busca;
    if ((link.classList.contains('chip') || ehPaginacao) && digitado !== estado.busca) {
      novoEstado.busca = digitado;
      if (ehPaginacao) novoEstado.pagina = 1;
    }
    buscar(novoEstado, { rolar: ehPaginacao });
  });

  // ---------- Renderização ----------
  function sincronizarFormulario() {
    if (inputBusca && inputBusca.value.trim() !== estado.busca) inputBusca.value = estado.busca;
    if (campoCategoria) campoCategoria.value = estado.categoria === 'todas' ? '' : estado.categoria;
    if (seletorOrdem) seletorOrdem.value = estado.ordem;
    if (titulo) titulo.textContent = tituloDoEstado(estado);

    // Campo oculto "destaque" (mantém o filtro se o form for enviado por GET)
    let campoDestaque = document.getElementById('filtroDestaque');
    if (estado.destaque && !campoDestaque) {
      campoDestaque = document.createElement('input');
      campoDestaque.type = 'hidden';
      campoDestaque.name = 'destaque';
      campoDestaque.value = '1';
      campoDestaque.id = 'filtroDestaque';
      form.appendChild(campoDestaque);
    } else if (!estado.destaque && campoDestaque) {
      campoDestaque.remove();
    }

    // Chips: estado ativo e hrefs preservando os outros filtros
    raiz.querySelectorAll('.chip').forEach((chip) => {
      const categoria = chip.dataset.categoria || 'todas';
      const ativo = categoria === estado.categoria;
      chip.classList.toggle('ativo', ativo);
      if (ativo) chip.setAttribute('aria-current', 'true');
      else chip.removeAttribute('aria-current');
      chip.href = urlDoEstado(comMudancas({ categoria }));
    });
  }

  // Mesmo texto da contagem do catalogo.ejs
  function renderizarTotal(n) {
    if (!total) return;
    const forte = document.createElement('strong');
    forte.textContent = String(n);
    const partes = [forte, ' produto' + (n !== 1 ? 's' : '')];
    if (estado.busca) partes.push(' para “' + estado.busca + '”');
    total.replaceChildren(...partes);
  }

  // Pílula que remove um filtro (mesma marcação do catalogo.ejs)
  function itemFiltroAtivo(texto, rotuloRemover, urlLimpar) {
    const item = criar('a', 'filtro-ativo', texto);
    item.href = urlLimpar;
    const x = criar('span', 'filtro-ativo-x', '✕');
    x.setAttribute('aria-hidden', 'true');
    item.append(x, criar('span', 'sr-only', ' (' + rotuloRemover + ')'));
    return item;
  }

  function renderizarFiltrosAtivos() {
    if (!filtrosAtivos) return;
    const itens = [];
    if (estado.busca) {
      itens.push(itemFiltroAtivo('“' + estado.busca + '”', 'remover busca',
        urlDoEstado(comMudancas({ busca: '' }))));
    }
    if (estado.destaque) {
      itens.push(itemFiltroAtivo('Em destaque', 'remover filtro',
        urlDoEstado(comMudancas({ destaque: false }))));
    }
    filtrosAtivos.replaceChildren(...itens);
    filtrosAtivos.hidden = itens.length === 0;
  }

  // Mesma regra de imgUrl() em src/config/helpers-view.js
  function urlImagem(imagem) {
    if (imagem && String(imagem).startsWith('http')) return imagem;
    return imagem ? '/images/' + imagem : PLACEHOLDER_IMAGEM;
  }

  // Mesma regra de formatarPreco() em src/config/helpers-view.js
  function formatarPreco(valor) {
    return Number(valor).toFixed(2).replace('.', ',');
  }

  function criar(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }

  // Mesma estrutura e classes de views/partials/card-produto.ejs (sem descrição;
  // o nome é o link esticado sobre o card). Sem a classe "animado": o grid já
  // faz um fade curto de opacidade enquanto carrega.
  function criarCard(produto) {
    const card = criar('article', 'card-produto');

    const blocoImagem = criar('div', 'card-produto-imagem');
    const img = document.createElement('img');
    img.src = urlImagem(produto.imagem);
    img.alt = produto.nome || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    blocoImagem.appendChild(img);
    if (produto.destaque) blocoImagem.appendChild(criar('span', 'card-produto-badge', 'Destaque'));

    const corpo = criar('div', 'card-produto-body');
    corpo.appendChild(criar('p', 'card-produto-categoria', produto.categoria || ''));
    const nome = criar('h3', 'card-produto-nome');
    const link = criar('a', 'card-produto-link', produto.nome || '');
    link.href = '/produto/' + encodeURIComponent(produto.id);
    nome.appendChild(link);
    corpo.appendChild(nome);
    const preco = criar('p', 'card-produto-preco');
    preco.append(criar('small', '', 'R$'), ' ' + formatarPreco(produto.preco));
    corpo.appendChild(preco);

    card.append(blocoImagem, corpo);
    return card;
  }

  // Mesmos textos e botões do estado vazio do catalogo.ejs
  function criarEstadoVazio() {
    const vazio = criar('div', 'estado-vazio');
    vazio.appendChild(criar('h2', 'estado-vazio-titulo',
      estado.busca ? 'Nada encontrado para “' + estado.busca + '”' : 'Nada encontrado'));
    vazio.appendChild(criar('p', 'estado-vazio-descricao',
      'Tente outro nome ou fale com a gente pelo WhatsApp.'));
    const acoes = criar('div', 'estado-vazio-acoes');
    if (estado.busca || estado.categoria !== 'todas' || estado.destaque) {
      const todos = criar('a', 'btn btn-primario', 'Ver todos');
      todos.href = '/catalogo';
      acoes.appendChild(todos);
    }
    if (whatsappUrl) {
      const zap = criar('a', 'btn btn-whatsapp', 'Perguntar no WhatsApp');
      zap.href = whatsappUrl;
      zap.target = '_blank';
      zap.rel = 'noopener';
      acoes.appendChild(zap);
    }
    vazio.appendChild(acoes);
    return vazio;
  }

  function renderizarProdutos(produtos) {
    if (produtos.length === 0) {
      grid.replaceChildren(criarEstadoVazio());
      return;
    }
    grid.replaceChildren(...produtos.map(criarCard));
  }

  // Mesmo algoritmo de paginasVisiveis() do catalogo.ejs
  function paginasVisiveis(atual, totalPaginas) {
    const lista = [];
    for (let n = 1; n <= totalPaginas; n++) {
      if (n === 1 || n === totalPaginas || Math.abs(n - atual) <= 1) {
        const anterior = lista[lista.length - 1];
        if (typeof anterior === 'number' && n - anterior === 2) lista.push(n - 1);
        else if (typeof anterior === 'number' && n - anterior > 2) lista.push('…');
        lista.push(n);
      }
    }
    return lista;
  }

  // Conteúdo das setas: "‹ Anterior" / "Próxima ›" com o texto num span que
  // some no celular (só o símbolo fica visível)
  function conteudoSeta(el, proxima) {
    const texto = criar('span', 'paginacao-seta-texto', proxima ? 'Próxima' : 'Anterior');
    if (proxima) el.append(texto, ' ›');
    else el.append('‹ ', texto);
    return el;
  }

  function linkPagina(n, classe) {
    const a = criar('a', classe);
    a.href = urlDoEstado(Object.assign({}, estado, { pagina: n }));
    a.dataset.pagina = String(n);
    return a;
  }

  function setaDesabilitada(proxima) {
    const s = criar('span', 'paginacao-link paginacao-seta desabilitado');
    s.setAttribute('aria-disabled', 'true');
    return conteudoSeta(s, proxima);
  }

  function renderizarPaginacao(atual, totalPaginas) {
    if (!paginacaoWrap) return;
    if (totalPaginas <= 1) {
      paginacaoWrap.replaceChildren();
      return;
    }
    const nav = criar('nav', 'paginacao');
    nav.setAttribute('aria-label', 'Paginação');

    if (atual > 1) {
      const ant = conteudoSeta(linkPagina(atual - 1, 'paginacao-link paginacao-seta'), false);
      ant.rel = 'prev';
      nav.appendChild(ant);
    } else {
      nav.appendChild(setaDesabilitada(false));
    }

    paginasVisiveis(atual, totalPaginas).forEach((n) => {
      if (n === '…') {
        const r = criar('span', 'paginacao-reticencias', '…');
        r.setAttribute('aria-hidden', 'true');
        nav.appendChild(r);
        return;
      }
      const a = linkPagina(n, n === atual ? 'paginacao-link ativo' : 'paginacao-link');
      a.textContent = String(n);
      if (n === atual) a.setAttribute('aria-current', 'page');
      a.setAttribute('aria-label', 'Página ' + n);
      nav.appendChild(a);
    });

    if (atual < totalPaginas) {
      const prox = conteudoSeta(linkPagina(atual + 1, 'paginacao-link paginacao-seta'), true);
      prox.rel = 'next';
      nav.appendChild(prox);
    } else {
      nav.appendChild(setaDesabilitada(true));
    }

    paginacaoWrap.replaceChildren(nav);
  }

  function mostrarAviso(texto) {
    if (!aviso) return;
    aviso.textContent = texto;
    aviso.hidden = false;
  }

  function esconderAviso() {
    if (!aviso) return;
    aviso.hidden = true;
    aviso.textContent = '';
  }
}
