// Aba Equipe: código de convite, link do cliente, membros e papéis.
import { atualizar, rpc } from '../lib/dados.js';
import { supabase } from '../lib/supabase.js';
import { $$, esc, toast, copiar, executar } from './comum.js';

const PAPEIS = { dono: 'Dono', atendente: 'Atendente', entregador: 'Entregador' };
export const linkCliente = (slug) => `${location.origin}/#/pedir/${slug}`;

export function vEquipe(ctx) {
  const d = ctx.dados.deposito, dono = ctx.papel === 'dono';
  return `<div class="head"><div><h1>Equipe</h1><p class="muted">Quem usa o sistema neste depósito e como convidar mais gente.</p></div></div>
  <div class="two">
    <section class="panel"><div class="panel-h"><h3>Código de convite</h3></div><div class="panel-b" style="display:flex;flex-direction:column;gap:10px">
      ${dono && ctx.dados.convite ? `<span class="big-code">${esc(ctx.dados.convite)}</span>
      <p class="muted" style="margin:0">O entregador cria a conta dele no sistema e digita este código. Ele entra como <b>Entregador</b>; aqui você pode mudar para Atendente.</p>
      <div class="copybox"><code>${esc(location.origin)}</code><button class="btn sm" data-copiar="${esc(`Para entrar na equipe do ${d.nome}: abra ${location.origin}, crie sua conta e digite o código ${ctx.dados.convite}.`)}">Copiar instruções</button></div>
      <button class="btn sm ghost" id="novo-convite" style="align-self:flex-start">Gerar código novo</button>
      <small class="muted">Gere um código novo se o atual vazou. O antigo para de funcionar, e quem já está na equipe continua.</small>`
      : '<p class="muted" style="margin:0">Só o dono do depósito vê o código de convite. Peça a ele para convidar alguém novo.</p>'}
    </div></section>
    <section class="panel"><div class="panel-h"><h3>Link de pedidos para clientes</h3></div><div class="panel-b" style="display:flex;flex-direction:column;gap:10px">
      <p class="muted" style="margin:0">Mande no WhatsApp, coloque no Instagram ou num adesivo. O pedido cai direto na fila.</p>
      <div class="copybox"><code>${esc(linkCliente(d.slug))}</code><button class="btn sm primary" data-copiar="${esc(linkCliente(d.slug))}">Copiar link</button></div>
      <a class="btn sm ghost" href="${linkCliente(d.slug)}" target="_blank" rel="noopener" style="align-self:flex-start">Abrir como cliente</a>
    </div></section>
  </div>
  <section class="panel"><div class="panel-h"><h3>Pessoas</h3></div><div class="tbl-wrap"><table><thead><tr><th>Nome</th><th>Papel</th><th>Expediente</th><th></th></tr></thead><tbody>
  ${ctx.dados.membros.map((m) => `<tr><td><strong>${esc(m.nome)}</strong>${m.user_id === ctx.userId ? ' <small class="muted">(você)</small>' : ''}</td>
    <td>${dono && m.user_id !== ctx.userId ? `<select data-papel="${m.user_id}" aria-label="Papel de ${esc(m.nome)}">${['atendente', 'entregador'].map((p) => `<option value="${p}" ${m.papel === p ? 'selected' : ''}>${PAPEIS[p]}</option>`).join('')}</select>` : PAPEIS[m.papel]}</td>
    <td>${m.papel === 'entregador' ? (m.expediente_ativo ? '<span class="chip ok">Trabalhando</span>' : '<span class="chip st-cancelado">Fora</span>') : '<span class="muted">—</span>'}</td>
    <td class="r">${dono && m.user_id !== ctx.userId ? (ctx.armadoRemover === m.user_id ? `<button class="btn sm danger" data-remover-ok="${m.user_id}">Confirmar remoção</button>` : `<button class="btn sm ghost" data-remover="${m.user_id}">Remover</button>`) : ''}</td></tr>`).join('')}
  </tbody></table></div></section>
  ${dono ? `<section class="panel"><div class="panel-h"><h3>Dados do depósito</h3></div><div class="panel-b" style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
    <label class="field" style="flex:1;min-width:220px"><span>Nome que aparece para os clientes</span><input type="text" id="dep-nome" maxlength="80" value="${esc(d.nome)}"></label>
    <button class="btn" id="dep-salvar">Salvar nome</button></div></section>` : ''}`;
}

export function montarEquipe(ctx) {
  $$('[data-copiar]').forEach((b) => (b.onclick = () => copiar(b.dataset.copiar)));
  $$('[data-papel]').forEach((s) => (s.onchange = () => executar(s, async () => {
    await rpc('definir_papel', { usuario: s.dataset.papel, papel: s.value }); toast('Papel atualizado'); await ctx.recarregar(); })));
  const nc = document.getElementById('novo-convite');
  if (nc) nc.onclick = () => executar(nc, async () => { await rpc('gerar_novo_convite', { dep: ctx.dados.deposito.id }); toast('Código novo gerado'); await ctx.recarregar(); });
  $$('[data-remover]').forEach((b) => (b.onclick = () => { ctx.armadoRemover = b.dataset.remover; ctx.render(); }));
  $$('[data-remover-ok]').forEach((b) => (b.onclick = () => executar(b, async () => {
    const { error } = await supabase.from('membros').delete().eq('user_id', b.dataset.removerOk); if (error) throw new Error(error.message);
    ctx.armadoRemover = null; toast('Pessoa removida da equipe'); await ctx.recarregar(); })));
  const s = document.getElementById('dep-salvar');
  if (s) s.onclick = () => executar(s, async () => {
    const nome = document.getElementById('dep-nome').value.trim(); if (nome.length < 2) throw new Error('Digite o nome do depósito.');
    await atualizar('depositos', ctx.dados.deposito.id, { nome }); toast('Nome salvo'); await ctx.recarregar(); });
}
