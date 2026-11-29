/**
 * Proteção CSRF (synchronizer token)
 * - Gera um token por sessão e o expõe às views como `csrfToken`
 * - Exige o token (campo `_csrf` ou header `X-CSRF-Token`) em todo POST/PUT/DELETE
 */
const crypto = require('crypto');

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

function tokensIguais(enviado, esperado) {
  const a = Buffer.from(String(enviado || ''));
  const b = Buffer.from(String(esperado || ''));
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  res.locals.csrfToken = req.session.csrfToken;

  if (METODOS_SEGUROS.has(req.method)) return next();

  const enviado = req.body?._csrf || req.get('x-csrf-token');
  if (tokensIguais(enviado, req.session.csrfToken)) return next();

  req.flash('error', 'Sessão expirada ou requisição inválida. Tente novamente.');
  return res.redirect(req.session.adminId ? '/admin/dashboard' : '/admin/login');
}

module.exports = { csrfProtection };
