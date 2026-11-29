/**
 * Upload de imagens via Cloudinary
 * Imagens ficam permanentes mesmo após redeploy
 */

const cloudinary = require('cloudinary').v2;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const TIPOS_PERMITIDOS = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_SIZE = parseInt(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024;

// Erro de validação com texto pensado para o usuário (exibido pelo controller)
function erroPublico(mensagem) {
  const e = new Error(mensagem);
  e.publico = true;
  return e;
}

/**
 * Envia a imagem para o Cloudinary e retorna a URL pública.
 * Não remove a imagem anterior: o controller faz isso depois que o banco
 * for atualizado com sucesso (via removerImagem).
 */
async function processarUploadImagem(arquivo) {
  if (!arquivo) throw erroPublico('Nenhum arquivo enviado.');
  if (!TIPOS_PERMITIDOS.includes(arquivo.mimetype)) throw erroPublico('Tipo não permitido. Use JPEG, PNG ou WebP.');
  if (arquivo.size > MAX_SIZE) throw erroPublico('Arquivo muito grande. Máximo 5MB.');

  const resultado = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'divine-essence/produtos', resource_type: 'image' },
      (error, result) => { if (error) reject(error); else resolve(result); }
    );
    stream.end(arquivo.data);
  });

  return resultado.secure_url;
}

/**
 * Extrai o public_id de uma URL do Cloudinary.
 * Ex.: https://res.cloudinary.com/<cloud>/image/upload/v1712/divine-essence/produtos/abc.jpg
 *      → divine-essence/produtos/abc
 */
function extrairPublicId(url) {
  if (typeof url !== 'string' || !url.startsWith('https://res.cloudinary.com/')) return null;
  const marcador = '/upload/';
  const inicio = url.indexOf(marcador);
  if (inicio === -1) return null;

  const segmentos = url.slice(inicio + marcador.length).split('?')[0].split('/');
  const idxVersao = segmentos.findIndex(s => /^v\d+$/.test(s));
  const caminho = (idxVersao >= 0 ? segmentos.slice(idxVersao + 1) : segmentos).join('/');
  return caminho.replace(/\.[^/.]+$/, '') || null;
}

/**
 * Remove uma imagem do Cloudinary. Nunca lança erro (apenas registra no log),
 * para não interromper o fluxo principal.
 */
async function removerImagem(url) {
  const publicId = extrairPublicId(url);
  if (!publicId) return;
  try {
    const r = await cloudinary.uploader.destroy(publicId);
    if (r?.result !== 'ok') console.warn(`Cloudinary: não removeu "${publicId}" (${r?.result})`);
  } catch (e) {
    console.error(`Cloudinary: erro ao remover "${publicId}":`, e.message);
  }
}

module.exports = { processarUploadImagem, removerImagem, extrairPublicId };
