/**
 * Ambiente isolado para os testes de integração.
 *
 * Precisa ser carregado ANTES do app: fixa as variáveis de ambiente (o dotenv
 * não sobrescreve variáveis já definidas, então o .env do usuário não vaza),
 * aponta o SQLite para um arquivo temporário e bloqueia o Cloudinary.
 *
 * Cada arquivo de teste roda num processo próprio (node --test), então cada
 * um tem seu banco, suas sessões e seu contador de rate limit.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const pastaTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'divine-essence-teste-'));

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: '',              // nunca PostgreSQL (nem o de produção do .env)
  DB_PATH: path.join(pastaTemp, 'teste.db'),
  ADMIN_EMAIL: '',               // admin de dev padrão
  ADMIN_NOME: '',
  ADMIN_SENHA: '',               // senha de dev: admin-dev-123
  SESSION_SECRET: 'segredo-dos-testes',
  SITE_URL: '',
  CLOUDINARY_CLOUD_NAME: '',
  CLOUDINARY_API_KEY: '',
  CLOUDINARY_API_SECRET: '',
  CLOUDINARY_URL: '',
});

// Qualquer chamada ao Cloudinary durante os testes é registrada e falha na hora
const chamadasCloudinary = [];
const { uploader } = require('cloudinary').v2;
for (const metodo of ['upload', 'upload_stream', 'destroy']) {
  uploader[metodo] = () => {
    chamadasCloudinary.push(metodo);
    throw new Error(`Cloudinary chamado durante os testes (${metodo})`);
  };
}

const ADMIN = { email: 'admin@divineessence.com', senha: 'admin-dev-123' };

// Silencia os logs do app (setup, SQLite) para a saída dos testes ficar legível
const logOriginal = console.log;
console.log = () => {};

/** Roda o setup do banco temporário e devolve o app Express. */
async function prepararApp() {
  const setup = require('../database/setup');
  await setup();
  return require('../src/app');
}

/** Fecha o banco e apaga a pasta temporária. */
async function limparAmbiente() {
  const { fecharDb } = require('../src/config/database');
  await fecharDb();
  fs.rmSync(pastaTemp, { recursive: true, force: true });
  console.log = logOriginal;
}

/** Extrai o token CSRF de um HTML com <input name="_csrf">. */
function extrairCsrf(html) {
  const m = /name="_csrf" value="([^"]+)"/.exec(html);
  if (!m) throw new Error('Token CSRF não encontrado no HTML');
  return m[1];
}

/** Conta ocorrências de um trecho no texto. */
function contar(texto, trecho) {
  return texto.split(trecho).length - 1;
}

module.exports = { ADMIN, chamadasCloudinary, prepararApp, limparAmbiente, extrairCsrf, contar, pastaTemp };
