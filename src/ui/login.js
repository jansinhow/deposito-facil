// Entrar / criar conta, e primeiro acesso (criar depósito ou entrar com convite).
import { supabase } from '../lib/supabase.js';
import { rpc, traduzir } from '../lib/dados.js';
import { $, esc, executar, mostrarErro } from './comum.js';

export function telaLogin(view) {
  let modo = 'entrar';
  const desenhar = () => {
    view.innerHTML = `<div class="auth">
      <div><h1>${modo === 'entrar' ? 'Entrar' : 'Criar conta'}</h1>
        <p class="muted" style="margin:4px 0 0">Sistema de pedidos, entregas e caixa para depósitos de gás e água.</p></div>
      <section class="panel"><div class="panel-b">
        <div class="tabs filters"><button type="button" data-modo="entrar" aria-pressed="${modo === 'entrar'}">Já tenho conta</button><button type="button" data-modo="criar" aria-pressed="${modo === 'criar'}">Criar conta</button></div>
        <form id="f-auth" style="display:flex;flex-direction:column;gap:12px">
          <label class="field"><span>E-mail</span><input type="email" id="a-email" autocomplete="email" required></label>
          <label class="field"><span>Senha</span><input type="password" id="a-senha" autocomplete="${modo === 'entrar' ? 'current-password' : 'new-password'}" minlength="6" required></label>
          <p class="err" id="a-err" hidden></p>
          <p class="note" id="a-info" hidden></p>
          <button class="btn primary big" id="a-ok">${modo === 'entrar' ? 'Entrar' : 'Criar conta'}</button>
        </form>
        ${modo === 'entrar' ? '<button type="button" class="btn ghost sm" id="a-esqueci" style="align-self:flex-start">Esqueci a senha</button>' : ''}
      </div></section>
      <p class="muted" style="margin:0"><small>Entregador: crie sua conta e depois digite o código de convite que o dono do depósito passar.</small></p>
    </div>`;
    view.querySelectorAll('[data-modo]').forEach((b) => (b.onclick = () => { modo = b.dataset.modo; desenhar(); }));
    $('#f-auth').onsubmit = (e) => {
      e.preventDefault();
      const email = $('#a-email').value.trim(), senha = $('#a-senha').value;
      executar($('#a-ok'), async () => {
        if (modo === 'entrar') {
          const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
          if (error) throw new Error(traduzir(error));
        } else {
          const { data, error } = await supabase.auth.signUp({ email, password: senha, options: { emailRedirectTo: location.origin } });
          if (error) throw new Error(traduzir(error));
          if (!data.session) { const i = $('#a-info'); i.textContent = `Enviamos um link de confirmação para ${email}. Abra o e-mail, clique no link e depois volte aqui para entrar.`; i.hidden = false; }
        }
      }, 'a-err');
    };
    const esq = $('#a-esqueci');
    if (esq) esq.onclick = () => {
      const email = $('#a-email').value.trim();
      if (!email) return mostrarErro('Digite seu e-mail acima e toque de novo em "Esqueci a senha".', 'a-err');
      executar(esq, async () => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
        if (error) throw new Error(traduzir(error));
        const i = $('#a-info'); i.textContent = 'Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha.'; i.hidden = false;
      }, 'a-err');
    };
  };
  desenhar();
}

export function telaPrimeiroAcesso(view, email, aoConcluir) {
  view.innerHTML = `<div class="auth">
    <div><h1>Bem-vindo</h1><p class="muted" style="margin:4px 0 0">Conta <b>${esc(email)}</b>. Falta só um passo.</p></div>
    <section class="panel"><div class="panel-h"><h3>Sou dono do depósito</h3></div><div class="panel-b">
      <label class="field"><span>Nome do depósito</span><input type="text" id="d-nome" placeholder="Ex.: Gás do Júlio"></label>
      <label class="field"><span>Seu nome</span><input type="text" id="d-dono" autocomplete="given-name"></label>
      <p class="err" id="d-err" hidden></p>
      <button class="btn primary" id="d-ok">Criar meu depósito</button></div></section>
    <section class="panel"><div class="panel-h"><h3>Sou entregador ou atendente</h3></div><div class="panel-b">
      <label class="field"><span>Código de convite</span><input type="text" id="c-cod" maxlength="8" autocapitalize="characters" placeholder="Ex.: K7M2QX9A" style="text-transform:uppercase;letter-spacing:.15em"></label>
      <label class="field"><span>Seu nome</span><input type="text" id="c-nome" autocomplete="given-name"></label>
      <p class="err" id="c-err" hidden></p>
      <button class="btn" id="c-ok">Entrar no depósito</button></div></section>
    <button class="btn ghost sm" id="sair" style="align-self:flex-start">Sair desta conta</button>
  </div>`;
  $('#d-ok').onclick = (e) => executar(e.currentTarget, async () => {
    const nome = $('#d-nome').value.trim(), dono = $('#d-dono').value.trim();
    if (nome.length < 2 || !dono) throw new Error('Preencha o nome do depósito e o seu nome.');
    await rpc('criar_deposito', { nome, nome_dono: dono }); aoConcluir();
  }, 'd-err');
  $('#c-ok').onclick = (e) => executar(e.currentTarget, async () => {
    const codigo = $('#c-cod').value.trim(), nome = $('#c-nome').value.trim();
    if (codigo.length !== 8 || !nome) throw new Error('Digite o código de 8 letras e números e o seu nome.');
    await rpc('entrar_com_convite', { codigo, nome }); aoConcluir();
  }, 'c-err');
  $('#sair').onclick = () => supabase.auth.signOut();
}
