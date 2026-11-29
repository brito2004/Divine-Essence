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

// Inicializar banco de dados
// Inicializar banco e criar tabelas
async function inicializar() {
  const { execSync } = require('child_process');
  try {
    execSync('node database/setup.js', { stdio: 'inherit' });
  } catch(e) {
    console.error('Erro no setup:', e.message);
  }
}
inicializar();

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
      scriptSrc: ["'self'", "'unsafe-inline'"]
    }
  }
}));

// ============================================
// View Engine (EJS)
// ============================================
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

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
  console.error('Erro interno:', err.stack);
  res.status(500).send('<h1>Erro interno</h1><p>Ocorreu um erro inesperado.</p><a href="/">Voltar</a>');
});

// ============================================
// Iniciar servidor
// ============================================
app.listen(PORT, () => {
  console.log(`\n✨ Divine Essence rodando em: http://localhost:${PORT}`);
  console.log(`🔐 Painel admin: http://localhost:${PORT}/admin/login`);
  console.log(`📦 Ambiente: ${process.env.NODE_ENV || 'development'}\n`);
});

module.exports = app;
