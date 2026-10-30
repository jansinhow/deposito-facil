import './estilo.css';
import { supabase, configurado } from './lib/supabase.js';
import { meuVinculo, carregarDeposito, assinar, traduzir } from './lib/dados.js';
import { $, esc, toast, abrirModal, fecharModal, executar } from './ui/comum.js';
import { telaLogin, telaPrimeiroAcesso } from './ui/login.js';
import { telaPedir, telaAcompanhar } from './ui/cliente.js';
import { criarBalcao } from './ui/balcao.js';
import { criarEntregador } from './ui/entregador.js';
import { aoNovaPosicao } from './ui/mapa.js';
import { manterConectado } from './lib/conexao.js';

const view = $('#view');
const PAPEIS = { dono: 'Dono', atendente: 'Atendente', entregador: 'Entregador' };
let pararTempoReal = null, tela = null, iniciando = null, recarregarPendente = false, timerRecarga = null;

const ctx = { dados: null, papel: null, userId: null, armadoRemover: null,
  render() {
    if (!tela) return;
    const ativo = document.activeElement;
    if (ativo && view.contains(ativo) && /INPUT|TEXTAREA/.test(ativo.tagName) && ativo.type !== 'checkbox') { recarregarPendente = true; return; }
    view.innerHTML = tela.html(); tela.montar();
  },
  async recarregar() {
    ctx.dados = await carregarDeposito(ctx.dados.deposito.id, ctx.papel);
    document.getElementById('depName').textContent = ctx.dados.deposito.nome;
    ctx.render();
  } };

view.addEventListener('click', (e) => tela?.aoClicar(e));
document.getElementById('sheet').addEventListener('click', (e) => tela?.aoClicar(e));
view.addEventListener('change', (e) => tela?.aoMudar(e));
view.addEventListener('focusout', () => setTimeout(() => { if (recarregarPendente && !view.contains(document.activeElement)) { recarregarPendente = false; ctx.render(); } }, 50));

function topo(email) {
  $('#topRight').innerHTML = email ? `<span class="user-chip">${esc(ctx.dados?.membros.find((m) => m.user_id === ctx.userId)?.nome || email)}${ctx.papel ? ' · ' + PAPEIS[ctx.papel] : ''}<button id="sair">Sair</button></span>` : '';
  const s = $('#sair'); if (s) s.onclick = async () => { tela?.parar?.(); await supabase.auth.signOut(); };
}

function limpar() { pararTempoReal?.(); pararTempoReal = null; $('#aviso').hidden = true; tela?.parar?.(); tela = null; ctx.dados = null; ctx.papel = null; }

async function iniciar() {
  if (!configurado) { view.innerHTML = '<div class="auth"><h1>Falta configurar</h1><p class="note">Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY (arquivo .env ou variáveis de ambiente na Vercel).</p></div>'; return; }
  const h = location.hash;
  if (h.startsWith('#/pedir/')) { limpar(); topo(null); return telaPedir(view, decodeURIComponent(h.slice(8))); }
  if (h.startsWith('#/acompanhar/')) { limpar(); topo(null); return telaAcompanhar(view, decodeURIComponent(h.slice(13))); }

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { limpar(); topo(null); $('#depName').textContent = ''; return telaLogin(view); }
  ctx.userId = session.user.id;
  try {
    const v = await meuVinculo(ctx.userId);
    if (!v) { limpar(); topo(session.user.email); return telaPrimeiroAcesso(view, session.user.email, iniciar); }
    if (tela && ctx.papel === v.papel && ctx.dados?.deposito.id === v.depositoId) return;
    limpar();
    view.innerHTML = '<div class="loading">Carregando o depósito…</div>';
    ctx.papel = v.papel;
    ctx.dados = await carregarDeposito(v.depositoId, v.papel);
    $('#depName').textContent = ctx.dados.deposito.nome;
    tela = v.papel === 'entregador' ? criarEntregador(ctx) : criarBalcao(ctx);
    topo(session.user.email);
    ctx.render();
    const aoEvento = (tabela, payload) => {
      if (tabela === 'localizacoes') { if (payload.eventType === 'INSERT') aoNovaPosicao(payload.new); return; }
      if (tabela === 'membros' && payload.eventType === 'DELETE' && payload.old?.user_id === ctx.userId) { limpar(); return iniciar(); }
      clearTimeout(timerRecarga);
      timerRecarga = setTimeout(() => ctx.recarregar().catch(() => {}), 400);
    };
    pararTempoReal = manterConectado((onStatus) => assinar(v.depositoId, aoEvento, onStatus), {
      onAviso: (m) => { const a = $('#aviso'); a.textContent = m; a.hidden = false; },
      onVoltou: () => { $('#aviso').hidden = true; ctx.recarregar().catch(() => {}); },
    });
  } catch (e) {
    view.innerHTML = `<div class="auth"><h1>Não foi possível carregar</h1><p class="note">${esc(traduzir(e))}</p><button class="btn primary" onclick="location.reload()">Tentar de novo</button></div>`;
  }
}

function iniciarUmaVez() { if (!iniciando) iniciando = iniciar().finally(() => { iniciando = null; }); return iniciando; }

if (configurado) {
  supabase.auth.onAuthStateChange((evento) => {
    if (evento === 'SIGNED_IN' || evento === 'SIGNED_OUT' || evento === 'USER_UPDATED') setTimeout(iniciarUmaVez, 0);
    if (evento === 'PASSWORD_RECOVERY') setTimeout(() => novaSenha(), 0);
  });
}
window.addEventListener('hashchange', iniciarUmaVez);
window.addEventListener('online', () => { if (ctx.dados) ctx.recarregar().catch(() => {}); });
iniciarUmaVez();

function novaSenha() {
  abrirModal(`<h2>Criar nova senha</h2><label class="field"><span>Nova senha</span><input type="password" id="ns" minlength="6" autocomplete="new-password"></label><p class="err" id="m-err" hidden></p><div class="actions"><button class="btn primary" id="ns-ok">Salvar senha</button></div>`, () => {
    $('#ns-ok').onclick = (e) => executar(e.currentTarget, async () => {
      const { error } = await supabase.auth.updateUser({ password: $('#ns').value });
      if (error) throw new Error(traduzir(error));
      fecharModal(); toast('Senha alterada');
    });
  });
}
