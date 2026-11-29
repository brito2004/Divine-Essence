/**
 * Rotas Administrativas — Protegidas por autenticação
 */

const express = require('express');
const { rateLimit } = require('express-rate-limit');
const router = express.Router();
const { requireAuth, redirectIfAuthenticated } = require('../middlewares/auth');
const { csrfProtection } = require('../middlewares/csrf');
const AuthController = require('../controllers/AuthController');
const AdminProdutoController = require('../controllers/AdminProdutoController');
const AdminCategoriaController = require('../controllers/AdminCategoriaController');

// Todas as rotas admin exigem token CSRF nos POSTs
router.use(csrfProtection);

// Limita tentativas de login com falha: 10 a cada 15 minutos por IP.
// Como as falhas respondem com redirect (302), o status HTTP não serve para
// distinguir sucesso: o controller marca res.locals.falhaAutenticacao.
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => !res.locals.falhaAutenticacao,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    req.flash('error', 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.');
    res.redirect('/admin/login');
  },
});

// ----------------------------------------
// Autenticação
// ----------------------------------------
router.get('/login', redirectIfAuthenticated, AuthController.exibirLogin);
router.post('/login', redirectIfAuthenticated, limiteLogin, AuthController.processarLogin);
router.post('/logout', requireAuth, AuthController.logout);
router.get('/senha', requireAuth, AuthController.exibirAlterarSenha);
router.post('/senha', requireAuth, limiteLogin, AuthController.alterarSenha);

// ----------------------------------------
// Dashboard (protegido)
// ----------------------------------------
router.get('/dashboard', requireAuth, AdminProdutoController.dashboard);

// Redireciona /admin para dashboard
router.get('/', requireAuth, (req, res) => res.redirect('/admin/dashboard'));

// ----------------------------------------
// Produtos (protegidos)
// ----------------------------------------
router.get('/produtos', requireAuth, AdminProdutoController.listar);
router.get('/produtos/novo', requireAuth, AdminProdutoController.novoForm);
router.post('/produtos/novo', requireAuth, AdminProdutoController.criar);
router.get('/produtos/:id/editar', requireAuth, AdminProdutoController.editarForm);
router.post('/produtos/:id/editar', requireAuth, AdminProdutoController.atualizar);
router.post('/produtos/:id/excluir', requireAuth, AdminProdutoController.excluir);

// ----------------------------------------
// Categorias (protegidas)
// ----------------------------------------
router.get('/categorias', requireAuth, AdminCategoriaController.listar);
router.post('/categorias/nova', requireAuth, AdminCategoriaController.criar);
router.post('/categorias/:id/editar', requireAuth, AdminCategoriaController.atualizar);
router.post('/categorias/:id/excluir', requireAuth, AdminCategoriaController.excluir);

module.exports = router;
