/**
 * Divine Essence — JavaScript Administrativo
 *
 * Sem handlers inline nas views: tudo é ligado aqui com addEventListener.
 */

// ============================================
// Fallback de imagem (substitui os onerror inline)
// "error" não borbulha: escuta na fase de captura e troca uma única vez.
// ============================================
const PLACEHOLDER_IMAGEM = '/images/placeholder.svg';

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
  // Selects que enviam o formulário ao mudar (filtro de categoria da lista)
  // ============================================
  document.querySelectorAll('select[data-enviar-ao-mudar]').forEach((select) => {
    select.addEventListener('change', () => {
      if (select.form) select.form.submit();
    });
  });

  // ============================================
  // Modal de edição de categoria
  // Dados lidos de data-* (escapados pelo EJS): sem montar JS com strings do banco
  // ============================================
  const modalEditar = document.getElementById('modalEditar');
  const formEditar = document.getElementById('formEditar');
  if (modalEditar && formEditar) {
    let gatilho = null;
    const fecharModal = () => {
      modalEditar.classList.remove('ativo');
      if (gatilho) gatilho.focus();
    };
    document.querySelectorAll('.btn-editar-categoria').forEach((btn) => {
      btn.addEventListener('click', () => {
        gatilho = btn;
        formEditar.action = '/admin/categorias/' + encodeURIComponent(btn.dataset.id) + '/editar';
        document.getElementById('editNome').value = btn.dataset.nome || '';
        document.getElementById('editDescricao').value = btn.dataset.descricao || '';
        modalEditar.classList.add('ativo');
        document.getElementById('editNome').focus();
      });
    });
    const btnFechar = document.getElementById('btnFecharModal');
    if (btnFechar) btnFechar.addEventListener('click', fecharModal);
    modalEditar.addEventListener('click', (e) => {
      if (e.target === modalEditar) fecharModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalEditar.classList.contains('ativo')) fecharModal();
    });
  }

  // ============================================
  // Preview de imagem no upload
  // ============================================
  const inputImagem = document.getElementById('inputImagem');
  const previewImagem = document.getElementById('previewImagem');
  const uploadArea = document.getElementById('uploadArea');

  if (inputImagem) {
    inputImagem.addEventListener('change', (e) => {
      const arquivo = e.target.files[0];
      if (arquivo && arquivo.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (previewImagem) {
            previewImagem.src = ev.target.result;
            previewImagem.style.display = 'block';
          }
        };
        reader.readAsDataURL(arquivo);
      }
    });

    if (uploadArea) {
      uploadArea.addEventListener('click', () => inputImagem.click());

      // Área de upload acessível pelo teclado (role="button" tabindex="0")
      uploadArea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputImagem.click();
        }
      });
      
      uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = '#C9A96E';
      });

      uploadArea.addEventListener('dragleave', () => {
        uploadArea.style.borderColor = '';
      });

      uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.style.borderColor = '';
        const arquivo = e.dataTransfer.files[0];
        if (arquivo && arquivo.type.startsWith('image/')) {
          inputImagem.files = e.dataTransfer.files;
          const reader = new FileReader();
          reader.onload = (ev) => {
            if (previewImagem) {
              previewImagem.src = ev.target.result;
              previewImagem.style.display = 'block';
            }
          };
          reader.readAsDataURL(arquivo);
        }
      });
    }
  }

  // ============================================
  // Modais de confirmação
  // ============================================
  document.querySelectorAll('[data-confirmar]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const mensagem = btn.dataset.confirmar || 'Deseja confirmar esta ação?';
      const form = btn.closest('form') || document.querySelector(btn.dataset.form);
      
      if (confirm(mensagem) && form) {
        form.submit();
      }
    });
  });

  // ============================================
  // Auto-dismiss de alertas
  // ============================================
  document.querySelectorAll('.alerta').forEach(alerta => {
    setTimeout(() => {
      alerta.style.transition = 'opacity 0.5s ease';
      alerta.style.opacity = '0';
      setTimeout(() => alerta.remove(), 500);
    }, 4000);
  });

  // ============================================
  // Validação de formulário de produto
  // ============================================
  const formProduto = document.getElementById('formProduto');
  if (formProduto) {
    formProduto.addEventListener('submit', (e) => {
      const nome = document.getElementById('nome')?.value?.trim();
      const preco = document.getElementById('preco')?.value;
      const categoria = document.getElementById('categoria')?.value;

      let valido = true;
      const erros = [];

      if (!nome || nome.length < 2) {
        erros.push('Nome deve ter pelo menos 2 caracteres.');
        valido = false;
      }

      if (!preco || isNaN(parseFloat(preco)) || parseFloat(preco) <= 0) {
        erros.push('Insira um preço válido maior que zero.');
        valido = false;
      }

      if (!categoria) {
        erros.push('Selecione uma categoria.');
        valido = false;
      }

      if (!valido) {
        e.preventDefault();
        alert('Corrija os seguintes erros:\n\n' + erros.join('\n'));
      }
    });
  }

  // ============================================
  // Formatação de preço ao digitar
  // ============================================
  const inputPreco = document.getElementById('preco');
  if (inputPreco) {
    inputPreco.addEventListener('blur', () => {
      const valor = parseFloat(inputPreco.value);
      if (!isNaN(valor)) {
        inputPreco.value = valor.toFixed(2);
      }
    });
  }
});
