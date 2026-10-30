// Tela do entregador (celular): expediente com localização, pedidos livres e os dele.
import { acertoDe, diaLocal, linkWhatsApp, validaGasDoPovo, qtdPedido } from '../lib/regras.js';
import { rpc, enviarLocalizacao } from '../lib/dados.js';
import { criarRastreador } from '../lib/rastreio.js';
import { $, esc, fmt, hora, FORMAS, chip, tagsDe, totalPedido, abrirModal, fecharModal, toast, executar, minutosDesde } from './comum.js';

export function criarEntregador(ctx) {
  const st = { erroGps: '', ultimoEnvio: null, wake: null };
  const D = () => ctx.dados;
  const cli = (id) => D().clientes.find((c) => c.id === id) || { nome: '?', telefone: '', endereco: '', bairro: '', obs: '' };
  const tags = (p) => tagsDe(p, D().produtos);
  const eu = () => D().membros.find((m) => m.user_id === ctx.userId) || {};

  const rastreador = criarRastreador({
    enviar: (pos) => enviarLocalizacao(D().deposito.id, ctx.userId, pos),
    onErro: (m) => { st.erroGps = m; atualizarGps(); },
    onEnvio: () => { st.erroGps = ''; st.ultimoEnvio = new Date(); atualizarGps(); },
  });
  async function pedirWake() { try { st.wake = await navigator.wakeLock?.request('screen'); } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && rastreador.ativo) pedirWake(); });
  if (eu().expediente_ativo) { rastreador.iniciar(); pedirWake(); }

  const mapsLink = (c) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.endereco}, ${c.bairro}, Itaboraí - RJ`)}`;

  function gpsHtml() {
    const on = eu().expediente_ativo;
    if (!on) return `<div class="gps"><div><strong>Expediente desligado</strong><p>Ao iniciar, sua localização é enviada ao dono enquanto este app estiver aberto, até você encerrar.</p></div><button class="btn primary" data-act="exp-on">Iniciar expediente</button></div>`;
    const info = st.erroGps || (st.ultimoEnvio ? `Localização enviada ${minutosDesde(st.ultimoEnvio) < 1 ? 'agora' : 'às ' + hora(st.ultimoEnvio)}. Mantenha o app aberto na tela.` : 'Procurando sinal de GPS…');
    return `<div class="gps ${st.erroGps ? '' : 'on'}"><div><strong>Expediente ligado</strong><p id="gps-info">${esc(info)}</p></div><button class="btn" data-act="exp-off">Encerrar</button></div>`;
  }
  function atualizarGps() { const g = document.getElementById('gps'); if (g) g.innerHTML = gpsHtml(); }

  function card(p, mine) {
    const c = cli(p.cliente_id);
    const cobrar = p.pagamento === 'gasdopovo' ? 'Vale Gás do Povo · pegar o código' : p.pagamento === 'pix' ? 'Pix · conferir o comprovante' : p.pagamento === 'fiado' ? 'Fiado · não cobrar' : `${fmt(totalPedido(p))} em ${FORMAS[p.pagamento].toLowerCase()}`;
    return `<article class="deliv ${mine ? 'mine' : ''}">
      <div class="split"><span class="ped-num">#${p.numero}</span>${chip(p.status)}</div>
      <div><div class="addr">${esc(c.endereco)}</div><span class="muted">${esc(c.bairro)} · ${esc(c.nome)}</span>${c.obs ? `<br><small><b>Obs.:</b> ${esc(c.obs)}</small>` : ''}</div>
      <div>${tags(p)}${p.troca ? ' <small class="muted">trocar vasilhame</small>' : ''}${p.obs ? `<br><small><b>${esc(p.obs)}</b></small>` : ''}</div>
      <div class="cobrar"><span>Receber</span><b>${esc(cobrar)}</b></div>
      <div class="links"><a href="${mapsLink(c)}" target="_blank" rel="noopener">Abrir no mapa</a>${c.telefone ? `<a href="${linkWhatsApp(c.telefone, `Olá! Sou ${eu().nome || 'o entregador'} do ${D().deposito.nome}, estou a caminho com seu pedido.`)}" target="_blank" rel="noopener">WhatsApp do cliente</a><span class="muted">${esc(c.telefone)}</span>` : ''}</div>
      ${mine ? `<button class="btn primary big" data-act="entregar" data-id="${p.id}">Entreguei</button>` : `<button class="btn big" data-act="pegar" data-id="${p.id}">Levar esta entrega</button>`}
    </article>`;
  }

  function html() {
    const a = acertoDe(D().pedidos, D().acertos, ctx.userId, diaLocal(new Date()));
    const minhas = D().pedidos.filter((p) => p.status === 'rota' && p.entregador_id === ctx.userId).sort((x, y) => x.criado_em.localeCompare(y.criado_em));
    const livres = D().pedidos.filter((p) => p.status === 'novo').sort((x, y) => x.criado_em.localeCompare(y.criado_em));
    return `<div class="phone">
      <div id="gps">${gpsHtml()}</div>
      <div class="daybar"><div><b>${a.pedidos.length}</b><span>Entregues</span></div><div><b>${fmt(a.dinheiro)}</b><span>Dinheiro comigo</span></div><div><b>${a.cascos}</b><span>Vazios</span></div></div>
      <h2>Para entregar (${minhas.length})</h2>
      ${minhas.map((p) => card(p, true)).join('') || '<p class="note">Nada na sua rota agora. Pegue um pedido abaixo ou espere o balcão enviar.</p>'}
      <h2>Esperando entregador (${livres.length})</h2>
      ${livres.map((p) => card(p, false)).join('') || '<p class="note">Nenhum pedido esperando.</p>'}
      ${a.pedidos.length ? `<h2>Feitas hoje</h2><section class="panel"><div class="list">${a.pedidos.map((p) => `<div class="row" style="grid-template-columns:54px minmax(0,1fr) auto"><div class="ped-num">#${p.numero}<small>${hora(p.entregue_em)}</small></div><div class="ped-main"><strong>${esc(cli(p.cliente_id).nome)}</strong><span class="itens">${tags(p)}</span></div><div class="ped-val"><strong>${p.pagamento === 'gasdopovo' ? 'Vale' : fmt(totalPedido(p))}</strong><small class="muted">${FORMAS[p.pagamento]}</small></div></div>`).join('')}</div></section>` : ''}
    </div>`;
  }

  function modalEntrega(id) {
    const p = D().pedidos.find((x) => x.id === id);
    abrirModal(`<h2>Entregar pedido #${p.numero}</h2>
      <p class="muted" style="margin:0">${esc(cli(p.cliente_id).nome)} · ${tags(p)} · <b class="num">${fmt(totalPedido(p))}</b></p>
      <label class="field"><span>Como o cliente pagou</span><select id="m-forma">${['dinheiro', 'pix', 'cartao', 'fiado', 'gasdopovo'].map((k) => `<option value="${k}" ${k === p.pagamento ? 'selected' : ''}>${FORMAS[k]}</option>`).join('')}</select></label>
      <label class="field" id="m-vale-w"><span>Código do vale Gás do Povo</span><input type="text" id="m-vale" inputmode="numeric" value="${esc(p.vale_codigo || '')}"></label>
      <label class="check"><input type="checkbox" id="m-casco" ${p.troca ? 'checked' : ''}> Recolhi ${qtdPedido(p)} vasilhame(s) vazio(s)</label>
      <p class="err" id="m-err" hidden></p>
      <div class="actions"><button class="btn ghost" data-fechar>Voltar</button><button class="btn primary" id="m-ok">Confirmar entrega</button></div>`, () => {
      const f = $('#m-forma'), w = $('#m-vale-w'); const sync = () => (w.hidden = f.value !== 'gasdopovo'); f.onchange = sync; sync();
      $('#m-ok').onclick = (e) => executar(e.currentTarget, async () => {
        if (f.value === 'gasdopovo') { const er = validaGasDoPovo(p.itens, D().produtos); if (er) throw new Error(er); }
        await rpc('concluir_entrega', { pedido: p.id, forma: f.value, vale: $('#m-vale').value.trim() || null, recolheu: $('#m-casco').checked });
        fecharModal(); toast(`Pedido #${p.numero} entregue`); await ctx.recarregar();
      });
    });
  }

  async function aoClicar(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case 'entregar': modalEntrega(id); break;
      case 'pegar': await executar(b, async () => { await rpc('pegar_pedido', { pedido: id }); toast('Pedido na sua rota'); await ctx.recarregar(); }); break;
      case 'exp-on': await executar(b, async () => {
        await rpc('definir_expediente', { ativo: true }); await ctx.recarregar(); st.erroGps = '';
        if (rastreador.iniciar()) pedirWake(); atualizarGps(); }); break;
      case 'exp-off': await executar(b, async () => {
        rastreador.parar(); try { await st.wake?.release(); } catch {}
        await rpc('definir_expediente', { ativo: false }); st.ultimoEnvio = null; await ctx.recarregar(); }); break;
    }
  }

  return { html, montar: () => {}, aoClicar, aoMudar: () => {}, parar: () => rastreador.parar() };
}
