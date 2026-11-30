/**
 * Testes unitários dos helpers de descrição (blocosDescricao e textoSimples).
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { blocosDescricao, textoSimples } = require('../src/config/helpers-view');

// Formato real das descrições de produção (com \r\n, como vem de um textarea)
const DESCRICAO_REAL = [
  'O **Remas da Lattafa** é uma fragrância marcante e sofisticada.',
  '',
  '**Pirâmide Olfativa:**',
  '* **Topo:** Bergamota, Pimenta Rosa',
  '* **Coração:** Rosa, Jasmim',
  '* **Fundo:** Baunilha, Âmbar',
  '',
  '**Destaques:**',
  'Fixação de longa duração',
].join('\r\n');

const n = (texto) => ({ texto, negrito: true });
const t = (texto) => ({ texto, negrito: false });

describe('blocosDescricao', () => {
  it('converte a descrição de produção em subtítulos, parágrafos e lista', () => {
    assert.deepEqual(blocosDescricao(DESCRICAO_REAL), [
      { tipo: 'paragrafo', partes: [t('O '), n('Remas da Lattafa'), t(' é uma fragrância marcante e sofisticada.')] },
      { tipo: 'subtitulo', partes: [n('Pirâmide Olfativa:')] },
      { tipo: 'lista', itens: [
        [n('Topo:'), t(' Bergamota, Pimenta Rosa')],
        [n('Coração:'), t(' Rosa, Jasmim')],
        [n('Fundo:'), t(' Baunilha, Âmbar')],
      ] },
      { tipo: 'subtitulo', partes: [n('Destaques:')] },
      { tipo: 'paragrafo', partes: [t('Fixação de longa duração')] },
    ]);
  });

  it('junta linhas consecutivas num parágrafo; linha em branco separa', () => {
    assert.deepEqual(blocosDescricao('linha um\nlinha   dois\n\n\nterceira'), [
      { tipo: 'paragrafo', partes: [t('linha um linha dois')] },
      { tipo: 'paragrafo', partes: [t('terceira')] },
    ]);
  });

  it('aceita "- " e "• " como marcadores de lista', () => {
    assert.deepEqual(blocosDescricao('Inclui:\n- Creme\n• Splash'), [
      { tipo: 'paragrafo', partes: [t('Inclui:')] },
      { tipo: 'lista', itens: [[t('Creme')], [t('Splash')]] },
    ]);
  });

  it('subtítulo com dois-pontos fora do negrito', () => {
    assert.deepEqual(blocosDescricao('**Notas**:'), [{ tipo: 'subtitulo', partes: [n('Notas:')] }]);
  });

  it('mantém "**" sem par e *itálico* como texto literal', () => {
    assert.deepEqual(blocosDescricao('Preço **imperdível e *único*'), [
      { tipo: 'paragrafo', partes: [t('Preço **imperdível e *único*')] },
    ]);
    assert.deepEqual(blocosDescricao('**a** e **b'), [
      { tipo: 'paragrafo', partes: [n('a'), t(' e **b')] },
    ]);
  });

  it('não interpreta HTML: <script> sai como texto (a view escapa)', () => {
    const blocos = blocosDescricao('<script>alert(1)</script> **<b>x</b>**');
    assert.deepEqual(blocos, [
      { tipo: 'paragrafo', partes: [t('<script>alert(1)</script> '), n('<b>x</b>')] },
    ]);
  });

  it('texto vazio, só espaços ou null vira []', () => {
    assert.deepEqual(blocosDescricao(null), []);
    assert.deepEqual(blocosDescricao(undefined), []);
    assert.deepEqual(blocosDescricao(''), []);
    assert.deepEqual(blocosDescricao(' \r\n \n'), []);
  });
});

describe('textoSimples', () => {
  it('remove marcadores e colapsa espaços', () => {
    assert.equal(textoSimples(DESCRICAO_REAL),
      'O Remas da Lattafa é uma fragrância marcante e sofisticada. Pirâmide Olfativa: '
      + 'Topo: Bergamota, Pimenta Rosa; Coração: Rosa, Jasmim; Fundo: Baunilha, Âmbar. '
      + 'Destaques: Fixação de longa duração');
  });

  it('trunca sem cortar palavra e termina em "…" dentro do limite', () => {
    const r = textoSimples(DESCRICAO_REAL, 40);
    assert.equal(r, 'O Remas da Lattafa é uma fragrância…');
    assert.ok(r.length <= 40);
    for (const max of [5, 17, 60, 100, 150]) {
      const s = textoSimples(DESCRICAO_REAL, max);
      assert.ok(s.length <= max, `max ${max}: ${s.length}`);
      assert.ok(s.endsWith('…'));
    }
  });

  it('não trunca texto que cabe; max inválido não trunca', () => {
    assert.equal(textoSimples('Curto **demais**', 100), 'Curto demais');
    assert.equal(textoSimples('Curto demais', 'abc'), 'Curto demais');
    assert.equal(textoSimples('Curto demais', 0), 'Curto demais');
  });

  it('palavra única maior que o limite é cortada', () => {
    assert.equal(textoSimples('Supercalifragilístico', 6), 'Super…');
  });

  it('tira "**" soltos e mantém o resto como texto', () => {
    assert.equal(textoSimples('Oferta **imperdível <script>'), 'Oferta imperdível <script>');
  });

  it('null e vazio viram string vazia', () => {
    assert.equal(textoSimples(null), '');
    assert.equal(textoSimples('', 10), '');
  });
});
