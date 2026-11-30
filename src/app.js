/**
 * Divine Essence — Aplicação Principal
 * Ponto de entrada do servidor Express
 */

require('dotenv').config();

const express = require('express');
const path = require('path');
const session = require('express-session');
const flash = require('connect-flash');
const helmet = require('helmet');
const fileUpload = require('express-fileupload');
const methodOverride = require('method-override');
const crypto = require('crypto');
const { getDb } = require('./config/database');
const { middlewareLoja, verificarAmbiente } = require('./config/loja');
const { registrarHelpersView } = require('./config/helpers-view');
const setupBanco = require('../database/setup');

// Rotas
const rotasPublicas = require('./routes/publico');
const rotasAdmin = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================
// Configurações de Segurança
// ============================================
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      // Sem 'unsafe-inline': as views não têm <script> nem handlers inline
      scriptSrc: ["'self'"]
    }
  }
}));

// ============================================
// View Engine (EJS)
// ============================================
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// imgUrl e formatarPreco em todas as views (app.locals: funções puras, sem custo por requisição)
registrarHelpersView(app);

// ============================================
// Middlewares Globais
// ============================================
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.json({ limit: '10mb' }));
app.use(methodOverride('_method'));

// Upload de arquivos
app.use(fileUpload({
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE) || 5 * 1024 * 1024 },
  useTempFiles: false,
  abortOnLimit: true
}));

// Arquivos estáticos
app.use(express.static(path.join(__dirname, 'public')));

// ============================================
// Sessão e Flash
// ============================================
const isProd = process.env.NODE_ENV === 'production';

// Railway/Heroku ficam atrás de um proxy HTTPS: necessário para cookie
// "secure" e para o rate limit enxergar o IP real do cliente
if (isProd) app.set('trust proxy', 1);

let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
  if (isProd) {
    // Não derruba o site, mas usa um segredo aleatório (sessões caem a cada restart)
    console.error('⚠️  SESSION_SECRET não definida! Defina-a nas variáveis de ambiente.');
    sessionSecret = crypto.randomBytes(48).toString('hex');
  } else {
    sessionSecret = 'divine_essence_dev_secret';
  }
}

// Em produção (PostgreSQL), sessões ficam no banco: sobrevivem a deploys
// e não vazam memória. Em dev (SQLite), MemoryStore é suficiente.
let sessionStore;
const db = getDb();
if (db.type === 'postgres') {
  const PgSession = require('connect-pg-simple')(session);
  sessionStore = new PgSession({ pool: db.pool, tableName: 'sessoes', createTableIfMissing: true });
}

app.use(session({
  store: sessionStore,
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: isProd,
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 8
  }
}));

app.use(flash());

// ============================================
// Variáveis globais para as views
// ============================================
app.use((req, res, next) => {
  res.locals.anoAtual = new Date().getFullYear();
  res.locals.isAdmin = !!(req.session && req.session.adminId);
  next();
});
// Dados da loja (contato, redes, URL base) para header, footer e Open Graph
app.use(middlewareLoja);

// ============================================
// Rotas
// ============================================
app.use('/', rotasPublicas);
app.use('/admin', rotasAdmin);

// ============================================
// Erro 404
// ============================================
app.use((req, res) => {
  res.status(404).render('erro', {
    titulo: 'Página não encontrada',
    mensagem: 'A página que você está procurando não existe.',
    codigo: 404
  });
});

// ============================================
// Erro 500
// ============================================
app.use((err, req, res, next) => {
  console.error('Erro interno:', err.stack || err);
  if (res.headersSent) return next(err);
  // Erros de cliente já marcados pelo Express/body-parser (ex.: JSON malformado) mantêm o 4xx
  const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).render('erro', {
    titulo: status === 500 ? 'Erro interno' : 'Requisição inválida',
    mensagem: status === 500
      ? 'Ocorreu um erro inesperado. Tente novamente em instantes.'
      : 'Não foi possível processar a requisição.',
    codigo: status
  }, (erroRender, html) => {
    // Se até a view de erro falhar, responde com texto simples
    if (erroRender) {
      console.error('Falha ao renderizar a página de erro:', erroRender);
      return res.type('text').send('Erro interno do servidor.');
    }
    res.send(html);
  });
});

// ============================================
// Iniciar servidor
// ============================================
// O setup do banco (tabelas, categorias, admin inicial) roda uma única vez,
// aqui, antes de abrir a porta. Se falhar, o processo sai com código 1 em vez
// de subir com o banco quebrado (o Railway reinicia conforme restartPolicy).
async function iniciar() {
  verificarAmbiente();
  try {
    await setupBanco();
  } catch (e) {
    console.error('❌ Falha no setup do banco; servidor não será iniciado:', e);
    process.exit(1);
  }
  app.listen(PORT, () => {
    console.log(`\n✨ Divine Essence rodando em: http://localhost:${PORT}`);
    console.log(`🔐 Painel admin: http://localhost:${PORT}/admin/login`);
    console.log(`📦 Ambiente: ${process.env.NODE_ENV || 'development'}\n`);
  });
}

if (require.main === module) iniciar();

module.exports = app;
