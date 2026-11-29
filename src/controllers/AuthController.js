/**
 * Controller: Autenticação Admin
 * Gerencia login, logout, sessão e troca de senha do administrador
 */

const AdminModel = require('../models/AdminModel');

const SENHA_MIN = 10;

// Promisifica métodos de sessão baseados em callback
const regenerarSessao = req => new Promise((ok, falha) => req.session.regenerate(e => (e ? falha(e) : ok())));
const salvarSessao = req => new Promise((ok, falha) => req.session.save(e => (e ? falha(e) : ok())));

class AuthController {
  /**
   * Exibe página de login
   */
  static exibirLogin(req, res) {
    res.render('admin/login', {
      titulo: 'Acesso Administrativo — Divine Essence',
      erro: req.flash('error')[0] || null,
      sucesso: req.flash('success')[0] || null
    });
  }

  /**
   * Processa o login
   */
  static async processarLogin(req, res) {
    try {
      const { email, senha } = req.body;

      if (!email || !senha) {
        req.flash('error', 'Email e senha são obrigatórios.');
        return res.redirect('/admin/login');
      }

      const admin = await AdminModel.verificarCredenciais(email.trim(), senha);

      if (!admin) {
        // Conta para o rate limit da rota + delay para dificultar brute force
        res.locals.falhaAutenticacao = true;
        await new Promise(r => setTimeout(r, 500));
        req.flash('error', 'Email ou senha incorretos.');
        return res.redirect('/admin/login');
      }

      // Nova sessão a cada login (evita session fixation)
      await regenerarSessao(req);
      req.session.adminId = admin.id;
      req.session.adminNome = admin.nome;
      req.session.adminEmail = admin.email;
      req.flash('success', `Bem-vindo, ${admin.nome}!`);
      await salvarSessao(req);

      return res.redirect('/admin/dashboard');
    } catch (erro) {
      console.error('Erro no login:', erro);
      req.flash('error', 'Erro interno. Tente novamente.');
      return res.redirect('/admin/login');
    }
  }

  /**
   * Processa o logout
   */
  static logout(req, res) {
    req.session.destroy(err => {
      if (err) console.error('Erro ao destruir sessão:', err);
      res.clearCookie('connect.sid');
      res.redirect('/admin/login');
    });
  }

  /**
   * Exibe o formulário de troca de senha
   */
  static exibirAlterarSenha(req, res) {
    res.render('admin/senha', {
      titulo: 'Alterar Senha — Admin',
      adminNome: req.session.adminNome,
      sucesso: req.flash('success')[0] || null,
      erro: req.flash('error')[0] || null,
    });
  }

  /**
   * Processa a troca de senha
   */
  static async alterarSenha(req, res) {
    const voltar = msg => { req.flash('error', msg); return res.redirect('/admin/senha'); };
    try {
      const { senhaAtual, novaSenha, confirmarSenha } = req.body;

      if (!senhaAtual || !novaSenha || !confirmarSenha) return voltar('Preencha todos os campos.');
      if (novaSenha.length < SENHA_MIN) return voltar(`A nova senha deve ter pelo menos ${SENHA_MIN} caracteres.`);
      if (novaSenha !== confirmarSenha) return voltar('A confirmação não confere com a nova senha.');
      if (novaSenha === senhaAtual) return voltar('A nova senha deve ser diferente da atual.');

      const ok = await AdminModel.verificarSenha(req.session.adminId, senhaAtual);
      if (!ok) {
        res.locals.falhaAutenticacao = true;
        await new Promise(r => setTimeout(r, 500));
        return voltar('Senha atual incorreta.');
      }

      await AdminModel.atualizarSenha(req.session.adminId, novaSenha);
      req.flash('success', 'Senha alterada com sucesso!');
      return res.redirect('/admin/senha');
    } catch (erro) {
      console.error('Erro ao alterar senha:', erro);
      return voltar('Erro interno. Tente novamente.');
    }
  }
}

module.exports = AuthController;
