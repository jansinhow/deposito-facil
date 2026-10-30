// Utilidades de tela compartilhadas.
import { totalPedido } from '../lib/regras.js';

export const $ = (s) => document.querySelector(s);
export const $$ = (s) => [...document.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const TZ = { timeZone: 'America/Sao_Paulo' };
export const hora = (d) => new Date(d).toLocaleTimeString('pt-BR', { ...TZ, hour: '2-digit', minute: '2-digit' });
export const dataBR = (d) => new Date(d).toLocaleDateString('pt-BR', { ...TZ, day: '2-digit', month: '2-digit' });
export const diaBR = (dia) => new Date(dia + 'T12:00:00').toLocaleDateString('pt-BR');
export const digits = (s) => String(s || '').replace(/\D/g, '');
export const minutosDesde = (d) => Math.max(0, Math.round((Date.now() - new Date(d)) / 60000));

export const FORMAS = { pix: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', fiado: 'Fiado', gasdopovo: 'Gás do Povo', repasse: 'Repasse Caixa' };
export const STATUS = { novo: 'Novo', rota: 'Em rota', entregue: 'Entregue', cancelado: 'Cancelado' };
export const CANAIS = { telefone: 'Telefone', whatsapp: 'WhatsApp', balcao: 'Balcão', link: 'Link do cliente' };

export const chip = (st) => `<span class="chip st-${st}">${STATUS[st]}</span>`;
export const tagsDe = (p, produtos) => (p.itens || []).map((i) => {
  const pr = produtos.find((x) => x.id === i.produto_id);
  return `<span class="tag">${i.qtd}× ${esc(pr ? pr.codigo : '?')}</span>`;
}).join('');
export { totalPedido };

export function abrirModal(html, montar) {
  $('#sheet').innerHTML = html; $('#modal').hidden = false;
  if (montar) montar();
  const f = $('#sheet').querySelector('input,select,button.primary'); if (f) f.focus();
}
export function fecharModal() { $('#modal').hidden = true; $('#sheet').innerHTML = ''; }
let tT;
export function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(tT); tT = setTimeout(() => (el.hidden = true), 3000); }
export function mostrarErro(t, id = 'm-err') { const e = document.getElementById(id); if (e) { e.textContent = t; e.hidden = false; } else toast(t); }

/** Desabilita o botão enquanto a ação roda; mostra o erro do banco se falhar. */
export async function executar(botao, acao, idErro) {
  if (botao) botao.disabled = true;
  try { return await acao(); }
  catch (e) { mostrarErro(e.message, idErro); return undefined; }
  finally { if (botao && document.body.contains(botao)) botao.disabled = false; }
}

export async function copiar(txt) {
  try { await navigator.clipboard.writeText(txt); toast('Copiado'); }
  catch { abrirModal(`<h2>Copie o texto</h2><textarea id="m-copy" rows="5">${esc(txt)}</textarea><div class="actions"><button class="btn primary" data-fechar>Pronto</button></div>`, () => { const t = $('#m-copy'); t.focus(); t.select(); }); }
}

document.addEventListener('click', (e) => {
  if (e.target.id === 'modal' || e.target.closest('[data-fechar]')) fecharModal();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) fecharModal(); });
