# 🌸 Divine Essence — Catálogo Online

Perfumaria premium com catálogo público e painel administrativo completo.

---

## 🚀 Rodando Localmente

```bash
# 1. Instale as dependências
npm install

# 2. Copie o .env.example para .env e ajuste os valores
cp .env.example .env

# 3. Inicie o servidor (roda o setup do banco uma vez e sobe o site)
npm start
```

O setup (tabelas, categorias, admin inicial e produtos de exemplo) roda automaticamente
a cada inicialização e é idempotente. Para rodá-lo sozinho: `npm run setup`.
Se o setup falhar, o servidor **não sobe** (sai com código 1) e o erro aparece no log.

Acesse em **http://localhost:3000**
Painel admin em **http://localhost:3000/admin/login**

O admin inicial usa `ADMIN_EMAIL` / `ADMIN_SENHA` do `.env`. Se `ADMIN_SENHA` ficar vazia
em desenvolvimento, o setup cria uma senha de dev e a mostra no terminal. Troque-a em
**/admin/senha** depois do primeiro acesso.

Para desenvolvimento com auto-reload: `npm run dev`

---

## ☁️ Deploy no Railway (Produção)

### Pré-requisitos
- Conta no [Railway](https://railway.app) (gratuita)
- Conta no [GitHub](https://github.com) (gratuita)
- [Git](https://git-scm.com) instalado

### Passo a passo

**1. Suba o código para o GitHub**
```bash
git init
git add .
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/divine-essence.git
git push -u origin main
```

**2. Crie o projeto no Railway**
- Acesse [railway.app](https://railway.app) → New Project
- Escolha **Deploy from GitHub repo**
- Selecione o repositório `divine-essence`

**3. Adicione o banco PostgreSQL**
- No painel do projeto, clique em **+ New** → **Database** → **PostgreSQL**
- O Railway cria o banco e define `DATABASE_URL` automaticamente

**4. Configure as variáveis de ambiente**
- Clique no seu serviço Node.js → aba **Variables** → **Add Variables**

```
NODE_ENV               = production
SESSION_SECRET         = cole_uma_string_aleatoria_longa_aqui
ADMIN_EMAIL            = seu@email.com
ADMIN_SENHA            = uma_senha_forte_e_unica
ADMIN_NOME             = Administrador
CLOUDINARY_CLOUD_NAME  = ...
CLOUDINARY_API_KEY     = ...
CLOUDINARY_API_SECRET  = ...
SITE_URL               = https://seu-dominio (recomendado; usado no Open Graph e no sitemap)
```

Sem `CLOUDINARY_*` o site sobe, mas o log avisa e o upload de imagens pelo painel não funciona.

**Dados da loja (opcionais).** Contato e redes sociais ficam em `src/config/loja.js`, com os
valores atuais como padrão. Para trocar sem mexer no código, defina no Railway:

| Variável | Para que serve | Padrão |
|---|---|---|
| `LOJA_WHATSAPP` | Número do botão "Falar pelo WhatsApp" e do rodapé (só dígitos, com DDI) | `5511966828706` |
| `LOJA_TELEFONE` | Telefone exibido no rodapé | `(11) 96682-8706` |
| `LOJA_EMAIL` | E-mail exibido no rodapé | `albanez_25@hotmail.com` |
| `LOJA_INSTAGRAM` | URL completa do Instagram (oculto se vazio) | vazio |
| `LOJA_FACEBOOK` | URL completa do Facebook (oculto se vazio) | vazio |
| `LOJA_ENDERECO` | Endereço no rodapé (oculto se vazio) | vazio |
| `LOJA_IMAGEM_OG` | Imagem da prévia de links nas páginas sem foto de produto (JPG/PNG 1200x630) | `/images/placeholder.svg` |
| `SITE_URL` | URL pública do site, sem barra no fim | host da requisição |

> Gere o SESSION_SECRET com:
> `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

**5. Deploy**
- Railway faz o deploy automaticamente após salvar as variáveis
- O setup do banco roda sozinho ao iniciar o servidor (`startCommand` do `railway.toml`:
  `node src/app.js`, o mesmo do `npm start`)
- `robots.txt` e `sitemap.xml` são gerados automaticamente (`/robots.txt`, `/sitemap.xml`)
- Acesse a URL gerada pelo Railway (ex: `divine-essence.up.railway.app`)

---

## 📁 Estrutura

```
Divine-Essence/
├── src/
│   ├── app.js                    # Entrada do servidor
│   ├── config/database.js        # Adapter SQLite/PostgreSQL
│   ├── config/loja.js            # Contato, redes sociais e URL do site
│   ├── controllers/              # Lógica de cada rota
│   ├── models/                   # Acesso ao banco
│   ├── views/                    # Templates EJS
│   ├── routes/                   # Definição de rotas
│   ├── middlewares/              # Auth, upload
│   └── public/                   # CSS, JS, imagens
├── database/
│   └── setup.js                  # Cria tabelas e admin inicial
├── railway.toml                  # Configuração Railway (comando de start)
├── .env.example                  # Modelo de variáveis
└── package.json
```

---

## 🔒 Segurança

- Senhas com bcrypt (salt 12) e troca de senha pelo painel (`/admin/senha`)
- Sessões HTTP-only, `SameSite=Lax`, regeneradas a cada login
- Sessões guardadas no PostgreSQL em produção (sobrevivem a deploys)
- Cookies `secure` em produção (`NODE_ENV=production`, com `trust proxy`)
- Token CSRF em todos os formulários do painel
- Limite de 10 tentativas de login com falha a cada 15 minutos por IP
- Headers de segurança via Helmet
- Middleware de autenticação em todas as rotas admin

---

## 🛠️ Tecnologias

| Camada | Tecnologia |
|---|---|
| Backend | Node.js + Express |
| Banco (dev) | SQLite via node-sqlite3-wasm |
| Banco (prod) | PostgreSQL via pg |
| Templates | EJS |
| Autenticação | express-session + bcryptjs |
| Segurança | Helmet |
| Upload | express-fileupload + Cloudinary |
