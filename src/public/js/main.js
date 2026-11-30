/**
 * Divine Essence — JavaScript Principal
 * Interações do catálogo público
 *
 * Regras: nada de innerHTML com dados (cards montados com createElement/textContent)
 * e nenhum handler inline nas views (tudo via addEventListener).
 */

const PLACEHOLDER_IMAGEM = '/images/placeholder.svg';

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

  // ============================================
  // Smooth scroll para âncoras
  // ============================================
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', (e) => {
      const href = link.getAttribute('href');
      if (href.length < 2) return;
      const alvo = document.querySelector(href);
      if (alvo) {
        e.preventDefault();
        alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
});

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
  const seletorCategoria = document.getElementById('filtroCategoriaSelect');
  const seletorOrdem = document.getElementById('filtroOrdemSelect');
  const botaoEnviar = document.getElementById('filtroEnviar');
  const total = document.getElementById('catalogoTotal');
  const filtrosAtivos = document.getElementById('filtrosAtivos');
  const aviso = document.getElementById('catalogoAviso');
  const paginacaoWrap = document.getElementById('paginacaoWrap');

  // Com JS, filtra ao digitar/mudar: o botão "Filtrar" é desnecessário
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
        renderizarTotal(Number(dados.total) || 0);
        renderizarFiltrosAtivos();
        renderizarProdutos(Array.isArray(dados.produtos) ? dados.produtos : []);
        renderizarPaginacao(estado.pagina, Number(dados.totalPaginas) || 1);
        if (opcoes.rolar) {
          raiz.querySelector('.secao').scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  if (seletorCategoria) {
    seletorCategoria.addEventListener('change', () => {
      buscar(comMudancas({ categoria: seletorCategoria.value || 'todas' }));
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

  // Links internos do catálogo (tags, "limpar", paginação, "Ver todos"):
  // o href real é a fonte do novo estado, então sem JS eles funcionam igual.
  raiz.addEventListener('click', (e) => {
    const link = e.target.closest('a[href]');
    if (!link || !raiz.contains(link)) return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const url = new URL(link.href, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname !== '/catalogo') return;
    e.preventDefault();
    const novoEstado = estadoDaUrl(url.href);
    // Tag ou paginação clicada com digitação pendente: mantém o termo que está no campo.
    // Na paginação, um termo novo muda o resultado, então volta para a página 1.
    const ehPaginacao = !!link.closest('.paginacao');
    const digitado = inputBusca ? inputBusca.value.trim() : estado.busca;
    if ((link.classList.contains('filtro-tag') || ehPaginacao) && digitado !== estado.busca) {
      novoEstado.busca = digitado;
      if (ehPaginacao) novoEstado.pagina = 1;
    }
    buscar(novoEstado, { rolar: ehPaginacao });
  });

  // ---------- Renderização ----------
  function sincronizarFormulario() {
    if (inputBusca && inputBusca.value.trim() !== estado.busca) inputBusca.value = estado.busca;
    if (seletorCategoria) {
      const existe = Array.from(seletorCategoria.options).some((o) => o.value === estado.categoria);
      seletorCategoria.value = existe ? estado.categoria : 'todas';
    }
    if (seletorOrdem) seletorOrdem.value = estado.ordem;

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

    // Tags: estado ativo e hrefs preservando os outros filtros
    form.querySelectorAll('.filtro-tag').forEach((tag) => {
      const categoria = tag.dataset.categoria || 'todas';
      tag.classList.toggle('ativo', categoria === estado.categoria);
      tag.href = urlDoEstado(comMudancas({ categoria }));
    });
  }

  function renderizarTotal(n) {
    if (!total) return;
    const span = document.createElement('span');
    const forte = document.createElement('strong');
    forte.textContent = String(n);
    span.append(forte, ' produto' + (n !== 1 ? 's' : ''));
    total.replaceChildren(span);
  }

  function itemFiltroAtivo(rotulo, valor, urlLimpar) {
    const item = document.createElement('span');
    item.className = 'filtro-ativo';
    if (rotulo) item.append(rotulo + ' ');
    const forte = document.createElement('strong');
    forte.textContent = valor;
    const limpar = document.createElement('a');
    limpar.className = 'filtro-ativo-limpar';
    limpar.href = urlLimpar;
    limpar.textContent = '✕ limpar';
    item.append(forte, ' ', limpar);
    return item;
  }

  function renderizarFiltrosAtivos() {
    if (!filtrosAtivos) return;
    const itens = [];
    if (estado.busca) {
      itens.push(itemFiltroAtivo('Busca:', '"' + estado.busca + '"', urlDoEstado(comMudancas({ busca: '' }))));
    }
    if (estado.categoria !== 'todas') {
      itens.push(itemFiltroAtivo('Categoria:', estado.categoria, urlDoEstado(comMudancas({ categoria: 'todas' }))));
    }
    if (estado.destaque) {
      itens.push(itemFiltroAtivo('', 'Em Destaque', urlDoEstado(comMudancas({ destaque: false }))));
    }
    if (itens.length) {
      const tudo = document.createElement('a');
      tudo.className = 'filtros-ativos-limpar-tudo';
      tudo.href = '/catalogo';
      tudo.textContent = 'Limpar tudo';
      itens.push(tudo);
    }
    filtrosAtivos.replaceChildren(...itens);
    filtrosAtivos.hidden = itens.length === 0;
  }

  function urlImagem(imagem) {
    if (imagem && String(imagem).startsWith('http')) return imagem;
    return imagem ? '/images/' + imagem : PLACEHOLDER_IMAGEM;
  }

  function criar(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }

  function criarLinkProduto(id, classe, texto) {
    const a = criar('a', classe, texto);
    a.href = '/produto/' + encodeURIComponent(id);
    return a;
  }

  // Mesma estrutura e classes de views/partials/card-produto.ejs (variação do catálogo)
  function criarCard(produto) {
    const card = criar('article', 'card-produto animado');

    const blocoImagem = criar('div', 'card-produto-imagem');
    const img = document.createElement('img');
    img.src = urlImagem(produto.imagem);
    img.alt = produto.nome || '';
    img.loading = 'lazy';
    blocoImagem.appendChild(img);
    if (produto.destaque) blocoImagem.appendChild(criar('div', 'card-produto-badge', 'Destaque'));
    const overlay = criar('div', 'card-produto-overlay');
    overlay.appendChild(criarLinkProduto(produto.id, 'btn btn-primario btn-sm', 'Ver Produto'));
    blocoImagem.appendChild(overlay);

    const corpo = criar('div', 'card-produto-body');
    corpo.appendChild(criar('div', 'card-produto-categoria', produto.categoria || ''));
    corpo.appendChild(criar('h3', 'card-produto-nome', produto.nome || ''));
    if (produto.descricao) {
      const desc = String(produto.descricao);
      corpo.appendChild(criar('p', 'card-produto-descricao',
        desc.substring(0, 90) + (desc.length > 90 ? '...' : '')));
    }
    const rodape = criar('div', 'card-produto-footer');
    const preco = criar('div', 'card-produto-preco');
    preco.append(criar('small', '', 'R$'), ' ' + Number(produto.preco).toFixed(2).replace('.', ','));
    rodape.append(preco, criarLinkProduto(produto.id, 'btn btn-outline btn-sm', 'Ver mais'));
    corpo.appendChild(rodape);

    card.append(blocoImagem, corpo);
    return card;
  }

  // Mesmos textos do estado vazio do catalogo.ejs
  function criarEstadoVazio() {
    const vazio = criar('div', 'estado-vazio');
    vazio.appendChild(criar('div', 'estado-vazio-icone', '🌸'));
    vazio.appendChild(criar('h2', 'estado-vazio-titulo', 'Nenhum produto encontrado'));
    let texto;
    if (estado.busca) texto = 'Não encontramos produtos para "' + estado.busca + '". Tente outros termos.';
    else if (estado.categoria !== 'todas') texto = 'Ainda não há produtos na categoria "' + estado.categoria + '".';
    else texto = 'Nosso catálogo está sendo atualizado. Volte em breve!';
    vazio.appendChild(criar('p', 'estado-vazio-descricao', texto));
    const link = criar('a', 'btn btn-outline', 'Ver Todos os Produtos');
    link.href = '/catalogo';
    vazio.appendChild(link);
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

  function linkPagina(n, texto, classe) {
    const a = criar('a', classe, texto);
    a.href = urlDoEstado(Object.assign({}, estado, { pagina: n }));
    a.dataset.pagina = String(n);
    return a;
  }

  function setaDesabilitada(texto) {
    const s = criar('span', 'paginacao-link paginacao-seta desabilitado', texto);
    s.setAttribute('aria-disabled', 'true');
    return s;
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
      const ant = linkPagina(atual - 1, '‹ Anterior', 'paginacao-link paginacao-seta');
      ant.rel = 'prev';
      nav.appendChild(ant);
    } else {
      nav.appendChild(setaDesabilitada('‹ Anterior'));
    }

    paginasVisiveis(atual, totalPaginas).forEach((n) => {
      if (n === '…') {
        const r = criar('span', 'paginacao-reticencias', '…');
        r.setAttribute('aria-hidden', 'true');
        nav.appendChild(r);
        return;
      }
      const a = linkPagina(n, String(n), n === atual ? 'paginacao-link ativo' : 'paginacao-link');
      a.setAttribute('aria-label', 'Página ' + n);
      if (n === atual) a.setAttribute('aria-current', 'page');
      nav.appendChild(a);
    });

    if (atual < totalPaginas) {
      const prox = linkPagina(atual + 1, 'Próxima ›', 'paginacao-link paginacao-seta');
      prox.rel = 'next';
      nav.appendChild(prox);
    } else {
      nav.appendChild(setaDesabilitada('Próxima ›'));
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
