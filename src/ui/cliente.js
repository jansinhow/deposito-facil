// Páginas públicas, sem login: fazer pedido (#/pedir/<slug>) e acompanhar (#/acompanhar/<token>).
import { rpc } from '../lib/dados.js';
import { $, $$, esc, fmt, digits, FORMAS, chip, executar, toast } from './comum.js';

export async function telaPedir(view, slug) {
  view.innerHTML = '<div class="loading">Carregando…</div>';
  let cardapio;
  try { cardapio = await rpc('cardapio_publico', { slug }); } catch (e) { view.innerHTML = `<div class="phone"><p class="note">${esc(e.message)}</p></div>`; return; }
  if (!cardapio.length) { view.innerHTML = '<div class="phone"><h1>Link não encontrado</h1><p class="muted">Confira o endereço com o depósito.</p></div>'; return; }
  const nomeDep = cardapio[0].deposito_nome;
  document.getElementById('depName').textContent = nomeDep;
  document.title = `Pedir · ${nomeDep}`;
  const qtd = {};
  try { sessionStorage.setItem('df-slug', slug); } catch {}
  let salvo = {}; try { salvo = JSON.parse(localStorage.getItem('df-cliente') || '{}'); } catch {}
  view.innerHTML = `<div class="phone">
    <div><h1>Peça seu gás ou água</h1><p class="muted" style="margin:4px 0 0">${esc(nomeDep)} · entrega na sua porta.</p></div>
    ${cardapio.map((p) => `<div class="prod-card"><div><div class="cyl-code">${esc(p.codigo)}</div><span>${esc(p.nome)}</span><br><b class="num">${fmt(p.preco)}</b></div>
      <div class="step"><button type="button" data-cq="${p.produto_id}" data-d="-1" aria-label="Menos ${esc(p.codigo)}">−</button><output id="cq-${p.produto_id}">0</output><button type="button" data-cq="${p.produto_id}" data-d="1" aria-label="Mais ${esc(p.codigo)}">+</button></div></div>`).join('')}
    <label class="check"><input type="checkbox" id="cl-troca" checked> Tenho o vasilhame vazio para trocar</label>
    <section class="panel panel-b" style="display:flex;flex-direction:column;gap:10px">
      <div class="grid2"><label class="field"><span>Seu nome</span><input type="text" id="cl-nome" maxlength="80" autocomplete="name" value="${esc(salvo.nome || '')}"></label><label class="field"><span>WhatsApp</span><input type="tel" id="cl-tel" autocomplete="tel" placeholder="(21) 9…" value="${esc(salvo.telefone || '')}"></label></div>
      <label class="field"><span>Endereço com número</span><input type="text" id="cl-end" autocomplete="street-address" value="${esc(salvo.endereco || '')}"></label>
      <label class="field"><span>Bairro</span><input type="text" id="cl-bairro" value="${esc(salvo.bairro || '')}"></label>
      <span class="muted" style="font-weight:600;font-size:.85rem">Como vai pagar</span>
      <div class="pays">${['pix', 'dinheiro', 'cartao', 'gasdopovo'].map((k, i) => `<label><input type="radio" name="cl-pag" value="${k}" ${i === 0 ? 'checked' : ''}> ${k === 'cartao' ? 'Cartão na entrega' : FORMAS[k]}</label>`).join('')}</div>
      <label class="field" id="cl-troco-w" hidden><span>Troco para quanto?</span><input type="number" id="cl-troco" min="0" step="1" placeholder="Ex.: 150"></label>
      <label class="field" id="cl-vale-w" hidden><span>Código do vale (aplicativo Gás do Povo)</span><input type="text" id="cl-vale" inputmode="numeric"></label>
      <p class="err" id="m-err" hidden></p>
      <button class="btn primary big" id="cl-btn">Enviar pedido</button>
    </section></div>`;
  const tot = () => { const t = cardapio.reduce((s, p) => s + (qtd[p.produto_id] || 0) * p.preco, 0); $('#cl-btn').textContent = t ? `Enviar pedido · ${fmt(t)}` : 'Enviar pedido'; };
  $$('[data-cq]').forEach((b) => (b.onclick = () => { const id = b.dataset.cq; qtd[id] = Math.min(20, Math.max(0, (qtd[id] || 0) + Number(b.dataset.d))); $('#cq-' + id).textContent = qtd[id]; tot(); }));
  $$('input[name=cl-pag]').forEach((r) => (r.onchange = () => { const v = $('input[name=cl-pag]:checked').value; $('#cl-troco-w').hidden = v !== 'dinheiro'; $('#cl-vale-w').hidden = v !== 'gasdopovo'; }));
  $('#cl-btn').onclick = (e) => executar(e.currentTarget, async () => {
    const cliente = { nome: $('#cl-nome').value.trim(), telefone: $('#cl-tel').value.trim(), endereco: $('#cl-end').value.trim(), bairro: $('#cl-bairro').value.trim(), troca: $('#cl-troca').checked };
    const itens = cardapio.filter((p) => qtd[p.produto_id] > 0).map((p) => ({ produto_id: p.produto_id, qtd: qtd[p.produto_id] }));
    const pag = $('input[name=cl-pag]:checked').value, troco = Number($('#cl-troco').value);
    if (!itens.length) throw new Error('Escolha pelo menos um produto com o botão +.');
    if (!cliente.nome || digits(cliente.telefone).length < 10 || !cliente.endereco) throw new Error('Preencha nome, WhatsApp com DDD e endereço.');
    const [r] = await rpc('criar_pedido_publico', { slug, cliente, itens, pagamento: pag, obs: pag === 'dinheiro' && troco > 0 ? `Troco para ${fmt(troco)}` : '', vale: $('#cl-vale').value.trim() || null });
    try { localStorage.setItem('df-cliente', JSON.stringify(cliente)); } catch {}
    location.hash = `#/acompanhar/${r.token}`;
  });
}

let timer;
const slugSalvo = () => { try { return sessionStorage.getItem('df-slug'); } catch { return null; } };
export async function telaAcompanhar(view, token) {
  clearInterval(timer);
  const desenhar = async () => {
    let r;
    try { [r] = await rpc('situacao_publica', { token }); } catch (e) { toast(e.message); return; }
    if (!r) { view.innerHTML = '<div class="phone"><h1>Pedido não encontrado</h1></div>'; clearInterval(timer); return; }
    document.getElementById('depName').textContent = r.deposito_nome;
    const msg = { novo: 'Recebemos seu pedido. Já vamos separar.', rota: `Saiu para entrega${r.entregador_nome ? ' com ' + esc(r.entregador_nome) : ''}.`, entregue: 'Pedido entregue. Obrigado!', cancelado: 'Este pedido foi cancelado. Ligue para o depósito.' }[r.status];
    view.innerHTML = `<div class="phone"><section class="panel big-ok"><span class="muted">Pedido</span><span class="n">#${r.numero}</span>${chip(r.status)}<p style="margin:6px 0 0">${msg}</p><p class="muted" style="margin:0">${fmt(r.total)} · ${FORMAS[r.pagamento]}</p>
      <p class="muted" style="margin:6px 0 0"><small>Esta página se atualiza sozinha. Guarde o link para acompanhar.</small></p></section>
      ${slugSalvo() ? `<a class="btn" href="#/pedir/${esc(slugSalvo())}" style="text-align:center">Fazer outro pedido</a>` : ''}</div>`;
    if (r.status === 'entregue' || r.status === 'cancelado') clearInterval(timer);
  };
  view.innerHTML = '<div class="loading">Carregando…</div>';
  await desenhar();
  timer = setInterval(() => { if (!location.hash.includes(token)) return clearInterval(timer); desenhar(); }, 15000);
}
