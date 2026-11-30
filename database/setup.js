/**
 * Setup do banco de dados — SQLite e PostgreSQL
 * Execute sozinho: npm run setup  (ou node database/setup.js)
 * No boot do servidor, src/app.js importa e aguarda setup() antes de abrir a porta.
 * Idempotente: pode rodar a cada inicialização.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { getDb } = require('../src/config/database');

async function setup() {
  console.log('🚀 Iniciando setup...\n');
  const db = getDb();
  const isPg = db.type === 'postgres';

  // SQLite: exec não aceita múltiplos statements num só string com condicionais inline
  // Executa cada CREATE TABLE separadamente
  if (isPg) {
    await db.exec(`CREATE TABLE IF NOT EXISTS produtos (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      descricao TEXT,
      preco NUMERIC NOT NULL,
      categoria TEXT NOT NULL,
      imagem TEXT DEFAULT 'placeholder.svg',
      destaque INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )`);
  } else {
    await db.exec(`CREATE TABLE IF NOT EXISTS produtos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      descricao TEXT,
      preco REAL NOT NULL,
      categoria TEXT NOT NULL,
      imagem TEXT DEFAULT 'placeholder.svg',
      destaque INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT (datetime('now')),
      updated_at DATETIME DEFAULT (datetime('now'))
    )`);
  }
  console.log('✅ Tabela produtos OK');

  if (isPg) {
    await db.exec(`CREATE TABLE IF NOT EXISTS categorias (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL UNIQUE,
      descricao TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )`);
  } else {
    await db.exec(`CREATE TABLE IF NOT EXISTS categorias (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL UNIQUE,
      descricao TEXT,
      created_at DATETIME DEFAULT (datetime('now'))
    )`);
  }
  console.log('✅ Tabela categorias OK');

  if (isPg) {
    await db.exec(`CREATE TABLE IF NOT EXISTS admins (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      senha_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    )`);
  } else {
    await db.exec(`CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      senha_hash TEXT NOT NULL,
      created_at DATETIME DEFAULT (datetime('now'))
    )`);
  }
  console.log('✅ Tabela admins OK');

  // Inserir categorias padrão
  const categorias = [
    ['Perfumes','Fragrâncias exclusivas'],
    ['Body Splash','Águas perfumadas leves'],
    ['Cremes','Hidratação com fragrâncias'],
    ['Hidratantes','Loções hidratantes'],
    ['Kits','Conjuntos e presentes'],
    ['Outros','Outros produtos'],
  ];
  for (const [nome, descricao] of categorias) {
    try {
      if (isPg) {
        await db.run('INSERT INTO categorias (nome, descricao) VALUES (?,?) ON CONFLICT (nome) DO NOTHING', [nome, descricao]);
      } else {
        await db.run('INSERT OR IGNORE INTO categorias (nome, descricao) VALUES (?,?)', [nome, descricao]);
      }
    } catch (e) {
      console.warn(`⚠️  Categoria padrão "${nome}" não inserida:`, e.message);
    }
  }
  console.log('✅ Categorias OK');

  // Admin
  const isProd     = process.env.NODE_ENV === 'production';
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@divineessence.com';
  const adminNome  = process.env.ADMIN_NOME  || 'Administrador';
  // Senha padrão só existe em desenvolvimento; em produção ADMIN_SENHA é obrigatória
  const DEV_SENHA  = 'admin-dev-123';
  const adminSenha = process.env.ADMIN_SENHA || (isProd ? null : DEV_SENHA);

  const existe = await db.get('SELECT id FROM admins WHERE email = ?', [adminEmail]);
  if (existe) {
    console.log('ℹ️  Admin já existe, pulando.');
  } else if (!adminSenha) {
    console.error('⚠️  ADMIN_SENHA não definida: admin inicial NÃO foi criado. Defina-a e reinicie.');
  } else {
    const hash = await bcrypt.hash(adminSenha, 12);
    await db.run('INSERT INTO admins (nome, email, senha_hash) VALUES (?,?,?)', [adminNome, adminEmail, hash]);
    console.log('\n✅ Admin criado!');
    console.log('   📧 Email:', adminEmail);
    if (adminSenha === DEV_SENHA) {
      console.log(`   🔑 Senha (apenas dev): ${DEV_SENHA}`);
    } else {
      console.log('   🔑 Senha: a definida em ADMIN_SENHA');
    }
    console.log('   ⚠️  Troque a senha em /admin/senha após o primeiro acesso!\n');
  }

  // Produtos de exemplo
  const row = await db.get('SELECT COUNT(*) as total FROM produtos', []);
  const total = parseInt(row.total || row.count || 0);
  if (total === 0) {
    const produtos = [
      ['La Vie Est Belle','Fragrância floral oriental. Notas de íris, pralinê e baunilha.',289.90,'Perfumes',1],
      ['Velvet Rose','Elegância da rosa búlgara com framboesa e almíscar branco.',199.90,'Perfumes',1],
      ['Bloom Splash','Body splash com peônia, maçã verde e almíscar.',79.90,'Body Splash',1],
      ['Vanilla Dream','Hidratante com baunilha e coco. Textura sedosa.',89.90,'Hidratantes',0],
      ['Midnight Orchid','Orquídea negra, âmbar e sândalo. Fragrância misteriosa.',349.90,'Perfumes',1],
      ['Kit Presente Essencial','Perfume 100ml + body splash 200ml + hidratante 250ml.',299.90,'Kits',0],
    ];
    for (const [nome, descricao, preco, categoria, destaque] of produtos) {
      await db.run(
        'INSERT INTO produtos (nome,descricao,preco,categoria,imagem,destaque) VALUES (?,?,?,?,?,?)',
        [nome, descricao, preco, categoria, 'placeholder.svg', destaque]
      );
    }
    console.log('✅ Produtos de exemplo inseridos.');
  }

  console.log('\n🎉 Setup do banco concluído.\n');
}

module.exports = setup;

// Execução direta (npm run setup): sai com 0 em sucesso e 1 em falha.
// Quando importado pelo src/app.js, quem decide o que fazer é o chamador.
if (require.main === module) {
  setup()
    .then(() => process.exit(0))
    .catch(err => { console.error('❌ Erro no setup:', err); process.exit(1); });
}
