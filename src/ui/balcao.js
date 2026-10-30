// Telas do balcão (dono e atendente).
import { caixaDoDia, acertoDe, previsoesRecompra, validaGasDoPovo, mensagemRecompra, linkWhatsApp, diaLocal, qtdPedido } from '../lib/regras.js';
import { rpc, atualizar, inserir } from '../lib/dados.js';
import { $, $$, esc, fmt, hora, dataBR, diaBR, digits, FORMAS, CANAIS, chip, tagsDe, totalPedido, abrirModal, fecharModal, toast, executar, copiar } from './comum.js';
import { vMapa, montarMapa } from './mapa.js';
import { vEquipe, montarEquipe } from './equipe.js';

const hoje = () => diaLocal(new Date());
const diasDesde = (d) => Math.round((Date.parse(hoje()) - Date.parse(diaLocal(d))) / 86400000);

export function criarBalcao(ctx) {
  const ui = { aba: 'hoje', filtro: 'abertos', caixaDia: null, valesFiltro: 'pendente', recTodos: false, busca: '', armado: null };
  try { const a = localStorage.getItem('df-aba'); if (a) ui.aba = a; } catch {}
  const D = () => ctx.dados;
  const prod = (id) => D().produtos.find((p) => p.id === id);
  const cli = (id) => D().clientes.find((c) => c.id === id) || { nome: '?', telefone: '', endereco: '', bairro: '' };
  const entregadores = () => D().membros.filter((m) => m.papel === 'entregador');
  const nomeMembro = (id) => D().membros.find((m) => m.user_id === id)?.nome || '—';
  const tags = (p) => tagsDe(p, D().produtos);
  const abertos = () => D().pedidos.filter((p) => p.status === 'novo' || p.status === 'rota');
  const fiadoAberto = () => D().pedidos.filter((p) => p.status === 'entregue' && p.pagamento === 'fiado' && !p.pago);
  const valesPend = () => D().pedidos.filter((p) => p.pagamento === 'gasdopovo' && p.status === 'entregue' && p.vale_status === 'pendente');
  const estoqueBaixo = () => D().produtos.filter((p) => p.cheios < p.minimo);
  const previsoes = () => previsoesRecompra(D().clientes, D().pedidos, D().produtos);
  const recompraHoje = () => previsoes().filter((x) => x.faltam <= 1 && !x.avisado);
  const dono = () => ctx.papel === 'dono';

  // ---------- linhas e telas ----------
  function pedidoRow(p) {
    const c = cli(p.cliente_id);
    let act = '';
    if (p.status === 'novo') act = (entregadores().length ? `<select data-atribuir="${p.id}" aria-label="Escolher entregador"><option value="">Enviar com…</option>${entregadores().map((e) => `<option value="${e.user_id}">${esc(e.nome)}</option>`).join('')}</select>` : '')
      + `<button class="btn sm${entregadores().length ? '' : ' primary'}" data-act="entregar" data-id="${p.id}">Marcar entregue</button>`;
    if (p.status === 'rota') act = `<button class="btn sm primary" data-act="entregar" data-id="${p.id}">Marcar entregue</button>`;
    if (p.status === 'novo' || p.status === 'rota') act += ui.armado === p.id
      ? `<button class="btn sm danger" data-act="cancelar-ok" data-id="${p.id}">Confirmar cancelamento</button>`
      : `<button class="btn sm ghost" data-act="cancelar" data-id="${p.id}">Cancelar</button>`;
    return `<div class="row">
      <div class="ped-num">#${p.numero}<small>${diaLocal(p.criado_em) === hoje() ? hora(p.criado_em) : dataBR(p.criado_em)}</small></div>
      <div class="ped-main"><strong>${esc(c.nome)}</strong><span class="muted">${esc(c.endereco)}${c.bairro ? ' · ' + esc(c.bairro) : ''}</span>
        <span class="itens">${tags(p)}<small class="muted">${CANAIS[p.canal]}${p.obs ? ' · ' + esc(p.obs) : ''}</small></span></div>
      <div class="ped-val"><strong>${fmt(totalPedido(p))}</strong><small class="muted">${FORMAS[p.pagamento]}${p.pagamento === 'fiado' && p.status === 'entregue' && !p.pago ? ' · em aberto' : ''}</small></div>
      <div class="ped-st">${chip(p.status)}${p.entregador_id ? `<small class="muted">${esc(nomeMembro(p.entregador_id))}</small>` : ''}</div>
      <div class="ped-act">${act}</div></div>`;
  }

  function vHoje() {
    const cx = caixaDoDia(D().pedidos, D().movimentos, hoje()), ab = abertos();
    const pedHoje = D().pedidos.filter((p) => diaLocal(p.criado_em) === hoje() && p.status !== 'cancelado');
    const fa = fiadoAberto(), fTot = fa.reduce((s, p) => s + totalPedido(p), 0), fCli = new Set(fa.map((p) => p.cliente_id)).size;
    const vp = valesPend(), rh = recompraHoje(), vv = Number(D().deposito.vale_valor);
    const velhos = [...new Set(fa.filter((p) => diasDesde(p.entregue_em) > 30).map((p) => p.cliente_id))];
    const fila = ab.sort((a, b) => (a.status === 'novo' ? 0 : 1) - (b.status === 'novo' ? 0 : 1) || a.criado_em.localeCompare(b.criado_em));
    const alerts = [];
    estoqueBaixo().forEach((p) => alerts.push(['bad', `${p.codigo} abaixo do mínimo`, `${p.cheios} cheios em estoque, mínimo ${p.minimo}. Hora de pedir ao fornecedor.`, 'estoque', 'Ver estoque']));
    if (rh.length) alerts.push(['info', `${rh.length} cliente${rh.length > 1 ? 's' : ''} para avisar hoje`, 'O gás ou a água deles deve acabar até amanhã. Uma mensagem agora vira venda.', 'recompra', 'Ver lista']);
    if (velhos.length) alerts.push(['warn', `${velhos.length} fiado${velhos.length > 1 ? 's' : ''} com mais de 30 dias`, velhos.map((id) => cli(id).nome).join(', '), 'fiado', 'Cobrar']);
    if (vp.length) alerts.push(['warn', `${vp.length} vale${vp.length > 1 ? 's' : ''} do Gás do Povo a conferir`, `${fmt(vp.length * vv)} a receber da Caixa.`, 'gasdopovo', 'Conferir']);
    entregadores().forEach((e) => { const a = acertoDe(D().pedidos, D().acertos, e.user_id, hoje()); if (a.pedidos.length && !a.acerto) alerts.push(['info', `Acerto de ${e.nome} pendente`, `${a.pedidos.length} entrega${a.pedidos.length > 1 ? 's' : ''} hoje, ${fmt(a.dinheiro)} em dinheiro com ele.`, 'acerto', 'Fazer acerto']); });
    if (!entregadores().length) alerts.push(['info', 'Nenhum entregador na equipe', 'Passe o código de convite para seus entregadores entrarem.', 'equipe', 'Ver código']);
    const dia = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' });
    return `<div class="head"><div><h1>Hoje no ${esc(D().deposito.nome)}</h1><p class="muted">${dia.charAt(0).toUpperCase() + dia.slice(1)}</p></div><button class="btn primary" data-act="novo-pedido">+ Novo pedido</button></div>
    <div class="kpis">
      <div class="kpi"><span>Recebido hoje</span><b>${fmt(cx.entradas)}</b><small>${fmt(cx.f.dinheiro)} em dinheiro</small></div>
      <div class="kpi"><span>Pedidos hoje</span><b>${pedHoje.length}</b><small>${ab.filter((p) => p.status === 'novo').length} novo(s) · ${ab.filter((p) => p.status === 'rota').length} em rota</small></div>
      <div class="kpi"><span>Fiado em aberto</span><b>${fmt(fTot)}</b><small>${fCli} cliente${fCli === 1 ? '' : 's'}</small></div>
      <div class="kpi"><span>Vales a receber</span><b>${fmt(vp.length * vv)}</b><small>${vp.length} do Gás do Povo</small></div>
    </div>
    <div class="two">
      <section class="panel"><div class="panel-h"><h3>Fila de pedidos</h3><button class="btn sm ghost" data-aba="pedidos">Todos os pedidos</button></div>
        <div class="list">${fila.map(pedidoRow).join('') || '<div class="empty">Nenhum pedido em aberto. Os novos aparecem aqui na hora.</div>'}</div></section>
      <section class="panel"><div class="panel-h"><h3>Precisa de atenção</h3></div>
        <div class="alerts">${alerts.map((a) => `<div class="alert"><span class="dot ${a[0]}"></span><div><strong>${esc(a[1])}</strong><p>${esc(a[2])}</p></div><button class="btn sm" data-aba="${a[3]}">${a[4]}</button></div>`).join('') || '<div class="empty">Tudo em dia.</div>'}</div></section>
    </div>`;
  }

  function vPedidos() {
    const F = { abertos: ['Em aberto', (p) => p.status === 'novo' || p.status === 'rota'], hoje: ['Feitos hoje', (p) => diaLocal(p.criado_em) === hoje()],
      entregues: ['Entregues hoje', (p) => p.status === 'entregue' && diaLocal(p.entregue_em) === hoje()], todos: ['Últimos 7 dias', (p) => diasDesde(p.criado_em) <= 7] };
    const lista = D().pedidos.filter(F[ui.filtro][1]).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
    return `<div class="head"><div><h1>Pedidos</h1><p class="muted">Telefone, WhatsApp, balcão e link do cliente caem todos aqui.</p></div><button class="btn primary" data-act="novo-pedido">+ Novo pedido</button></div>
    <div class="filters">${Object.entries(F).map(([k, v]) => `<button data-act="filtro" data-v="${k}" aria-pressed="${ui.filtro === k}">${v[0]} (${D().pedidos.filter(v[1]).length})</button>`).join('')}</div>
    <section class="panel"><div class="list">${lista.map(pedidoRow).join('') || '<div class="empty">Nenhum pedido neste filtro.</div>'}</div></section>`;
  }

  function vAcerto() {
    const d = hoje();
    const ents = entregadores();
    return `<div class="head"><div><h1>Entregadores e acerto</h1><p class="muted">No fim do dia, confira o dinheiro que cada entregador trouxe contra o que o sistema registrou.</p></div></div>
    ${ents.length ? '' : '<p class="note">Ainda não há entregadores. Passe o código de convite da aba Equipe.</p>'}
    <div class="two" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))">${ents.map((e) => {
      const a = acertoDe(D().pedidos, D().acertos, e.user_id, d);
      return `<section class="panel"><div class="panel-h"><h3>${esc(e.nome)}</h3>${a.acerto ? `<span class="chip ok">Acerto feito ${hora(a.acerto.criado_em)}</span>` : a.pedidos.length ? '<span class="chip warn">Acerto pendente</span>' : ''}</div>
      <div class="panel-b"><div class="sum-lines">
        <div class="split"><span>Entregas concluídas</span><b>${a.pedidos.length}${a.emRota ? ` <small class="muted">+ ${a.emRota} em rota</small>` : ''}</b></div>
        <div class="split"><span><strong>Dinheiro para entregar no caixa</strong></span><b class="total-line">${fmt(a.dinheiro)}</b></div>
        <div class="split"><span>Pix (já caiu na conta)</span><b>${fmt(a.pix)}</b></div>
        <div class="split"><span>Cartão (maquininha)</span><b>${fmt(a.cartao)}</b></div>
        <div class="split"><span>Vendido fiado</span><b>${fmt(a.fiado)}</b></div>
        <div class="split"><span>Vales Gás do Povo</span><b>${a.vales}</b></div>
        <div class="split"><span>Vasilhames vazios recolhidos</span><b>${a.cascos}</b></div>
      </div>
      ${a.acerto ? `<p class="note" style="margin-top:12px">Entregou ${fmt(a.acerto.valor)}. ${Number(a.acerto.valor) === Number(a.acerto.esperado) ? 'Bateu certinho.' : `Diferença de ${fmt(a.acerto.valor - a.acerto.esperado)}.`}</p>`
        : a.pedidos.length ? `<div class="actions" style="margin-top:12px;align-items:flex-end"><label class="field" style="flex:1"><span>Dinheiro que ele entregou</span><input type="number" step="0.01" min="0" id="ac-${e.user_id}" value="${a.dinheiro.toFixed(2)}"></label><button class="btn primary" data-act="acertar" data-id="${e.user_id}">Confirmar acerto</button></div>` : '<p class="muted" style="margin:12px 0 0">Nenhuma entrega concluída hoje.</p>'}
      </div>
      <div class="list" style="border-top:1px solid var(--line)">${a.pedidos.map((p) => `<div class="row" style="grid-template-columns:54px minmax(0,1fr) auto"><div class="ped-num">#${p.numero}<small>${hora(p.entregue_em)}</small></div><div class="ped-main"><strong>${esc(cli(p.cliente_id).nome)}</strong><span class="itens">${tags(p)}</span></div><div class="ped-val"><strong>${p.pagamento === 'gasdopovo' ? 'Vale' : fmt(totalPedido(p))}</strong><small class="muted">${FORMAS[p.pagamento]}</small></div></div>`).join('')}</div>
      </section>`; }).join('')}</div>`;
  }

  function vCaixa() {
    const d = ui.caixaDia || hoje(), cx = caixaDoDia(D().pedidos, D().movimentos, d);
    const linhas = [
      ...cx.pedidos.map((p) => ({ h: p.entregue_em, desc: `Pedido #${p.numero} · ${cli(p.cliente_id).nome}`, forma: FORMAS[p.pagamento], v: p.pagamento === 'fiado' || p.pagamento === 'gasdopovo' ? null : totalPedido(p), nota: p.pagamento === 'fiado' ? 'a receber' : p.pagamento === 'gasdopovo' ? 'vale' : '' })),
      ...cx.movimentos.map((m) => ({ h: m.criado_em, desc: m.descricao, forma: FORMAS[m.forma], v: m.tipo === 'saida' ? -m.valor : Number(m.valor), nota: m.categoria })),
    ].sort((a, b) => b.h.localeCompare(a.h));
    const vv = Number(D().deposito.vale_valor);
    return `<div class="head"><div><h1>Caixa</h1><p class="muted">Fechamento do dia separado por forma de pagamento.</p></div>
      <label class="field"><span>Dia</span><input type="date" id="cx-data" value="${d}" max="${hoje()}"></label></div>
    <div class="two">
      <section class="panel"><div class="panel-h"><h3>Fechamento</h3><span class="muted">${diaBR(d)}</span></div><div class="panel-b"><div class="sum-lines">
        <div class="split"><span>Dinheiro</span><b>${fmt(cx.f.dinheiro)}</b></div>
        <div class="split"><span>Pix</span><b>${fmt(cx.f.pix)}</b></div>
        <div class="split"><span>Cartão</span><b>${fmt(cx.f.cartao)}</b></div>
        ${cx.f.repasse ? `<div class="split"><span>Repasse Gás do Povo</span><b>${fmt(cx.f.repasse)}</b></div>` : ''}
        <div class="split"><span><strong>Total que entrou</strong></span><b class="total-line">${fmt(cx.entradas)}</b></div>
        <div class="split"><span>Saídas (despesas e compras)</span><b style="color:var(--bad)">− ${fmt(cx.saidas)}</b></div>
        <div class="split"><span><strong>Saldo do dia</strong></span><b class="total-line">${fmt(cx.saldo)}</b></div>
        <div class="split"><span>Dinheiro que deve estar na gaveta</span><b>${fmt(cx.gaveta)}</b></div>
        <div class="split"><span class="muted">Vendido fiado (ainda não entrou)</span><b class="muted">${fmt(cx.fiado)}</b></div>
        <div class="split"><span class="muted">Vales Gás do Povo (a receber da Caixa)</span><b class="muted">${cx.nVales} · ${fmt(cx.nVales * vv)}</b></div>
      </div></div></section>
      <section class="panel"><div class="panel-h"><h3>Lançar saída</h3></div><div class="panel-b" style="display:flex;flex-direction:column;gap:10px">
        <label class="field"><span>Descrição</span><input type="text" id="s-desc" maxlength="120" placeholder="Ex.: conta de luz, manutenção da moto"></label>
        <div class="grid2"><label class="field"><span>Valor</span><input type="number" id="s-val" step="0.01" min="0" placeholder="0,00"></label>
        <label class="field"><span>Pago com</span><select id="s-forma"><option value="dinheiro">Dinheiro da gaveta</option><option value="pix">Pix</option><option value="cartao">Cartão</option></select></label></div>
        <label class="field"><span>Categoria</span><select id="s-cat"><option>Transporte</option><option>Contas</option><option>Funcionários</option><option>Manutenção</option><option>Outros</option></select></label>
        <p class="err" id="s-err" hidden></p>
        <button class="btn primary" data-act="saida">Lançar saída</button></div></section>
    </div>
    <section class="panel"><div class="panel-h"><h3>Movimentos do dia</h3></div><div class="tbl-wrap"><table><thead><tr><th>Hora</th><th>Descrição</th><th>Forma</th><th class="r">Valor</th></tr></thead><tbody>
    ${linhas.map((l) => `<tr><td>${hora(l.h)}</td><td>${esc(l.desc)}${l.nota ? ` <small class="muted">· ${esc(l.nota)}</small>` : ''}</td><td>${l.forma}</td><td class="r" style="${l.v < 0 ? 'color:var(--bad)' : ''}">${l.v === null ? '<span class="muted">—</span>' : fmt(l.v)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nenhum movimento neste dia.</td></tr>'}
    </tbody></table></div></section>`;
  }

  function listaClientes(q) {
    q = (q || '').toLowerCase();
    const qd = digits(q);
    const rows = D().clientes.filter((c) => !q || c.nome.toLowerCase().includes(q) || (qd && digits(c.telefone).includes(qd)) || c.bairro.toLowerCase().includes(q)).map((c) => {
      const h = D().pedidos.filter((p) => p.cliente_id === c.id && p.status !== 'cancelado').sort((a, b) => b.criado_em.localeCompare(a.criado_em));
      const deve = h.filter((p) => p.pagamento === 'fiado' && !p.pago && p.status === 'entregue').reduce((s, p) => s + totalPedido(p), 0);
      return { c, ult: h[0], n: h.length, deve };
    }).sort((a, b) => (b.ult?.criado_em || '').localeCompare(a.ult?.criado_em || ''));
    return rows.slice(0, 300).map((r) => `<tr><td><button class="btn ghost sm" style="border:0;padding:0;font-weight:700;text-align:left" data-act="cli" data-id="${r.c.id}">${esc(r.c.nome)}</button><br><small class="muted">${esc(r.c.bairro)}</small></td><td>${esc(r.c.telefone)}</td>
      <td>${r.ult ? `${dataBR(r.ult.criado_em)} ${tags(r.ult)}` : '<span class="muted">—</span>'}</td><td class="r">${r.n}</td><td class="r">${r.deve ? `<span class="chip bad">${fmt(r.deve)}</span>` : '<span class="muted">—</span>'}</td>
      <td class="r"><button class="btn sm" data-act="novo-pedido" data-cid="${r.c.id}">Pedido</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Ninguém encontrado. Os clientes são cadastrados sozinhos no primeiro pedido.</td></tr>';
  }
  const vClientes = () => `<div class="head"><div><h1>Clientes</h1><p class="muted">${D().clientes.length} cadastrados. O cadastro é criado sozinho no primeiro pedido.</p></div></div>
    <input type="search" id="cl-busca" placeholder="Buscar por nome, telefone ou bairro" value="${esc(ui.busca)}" style="max-width:420px;width:100%">
    <section class="panel"><div class="tbl-wrap"><table><thead><tr><th>Cliente</th><th>Telefone</th><th>Última compra</th><th class="r">Compras</th><th class="r">Fiado</th><th></th></tr></thead><tbody id="cl-lista">${listaClientes(ui.busca)}</tbody></table></div></section>`;

  function vEstoque() {
    const saiuHoje = (id) => D().pedidos.filter((p) => p.status === 'entregue' && diaLocal(p.entregue_em) === hoje()).reduce((s, p) => s + p.itens.filter((i) => i.produto_id === id).reduce((a, i) => a + i.qtd, 0), 0);
    return `<div class="head"><div><h1>Estoque</h1><p class="muted">Cheios saem a cada entrega. Vazios voltam quando o cliente devolve o vasilhame.</p></div></div>
    <div class="stock">${D().produtos.map((p) => { const max = Math.max(p.minimo * 3, p.cheios, 1), low = p.cheios < p.minimo, mg = p.preco > 0 ? (p.preco - p.custo) / p.preco * 100 : 0;
      return `<div class="cyl"><div class="cyl-top"><div><div class="cyl-code">${esc(p.codigo)}</div><small class="muted">${esc(p.nome)}</small></div>${low ? '<span class="chip bad">Repor</span>' : '<span class="chip ok">Ok</span>'}</div>
        <div class="counts"><div><b>${p.cheios}</b><span>Cheios</span></div><div><b>${p.vazios}</b><span>Vazios</span></div></div>
        <div><div class="meter" title="Mínimo: ${p.minimo}"><i class="${low ? 'low' : ''}" style="width:${Math.min(100, p.cheios / max * 100)}%"></i><em style="left:${p.minimo / max * 100}%"></em></div><small class="muted">Mínimo ${p.minimo} · saíram ${saiuHoje(p.id)} hoje</small></div>
        <div class="grid3"><label class="field"><span>Venda</span><input type="number" step="0.01" min="0" data-prod="${p.id}" data-k="preco" value="${p.preco}"></label><label class="field"><span>Custo</span><input type="number" step="0.01" min="0" data-prod="${p.id}" data-k="custo" value="${p.custo}"></label><label class="field"><span>Mínimo</span><input type="number" step="1" min="0" data-prod="${p.id}" data-k="minimo" value="${p.minimo}"></label></div>
        <small class="muted">Margem ${mg.toFixed(0)}% · lucro de ${fmt(p.preco - p.custo)} por unidade</small></div>`; }).join('')}</div>
    <section class="panel"><div class="panel-h"><h3>Chegou carga do fornecedor</h3><small class="muted">Troca vazios por cheios e lança a saída no caixa</small></div>
      <div class="panel-b" style="display:flex;flex-direction:column;gap:10px"><div class="grid2">
        <label class="field"><span>Produto</span><select id="cp-prod">${D().produtos.map((p) => `<option value="${p.id}">${esc(p.codigo)} · ${esc(p.nome)}</option>`).join('')}</select></label>
        <label class="field"><span>Quantidade de cheios</span><input type="number" id="cp-qtd" min="1" step="1" value="20"></label>
        <label class="field"><span>Custo por unidade</span><input type="number" id="cp-custo" min="0" step="0.01" value="${D().produtos[0]?.custo ?? 0}"></label>
        <label class="field"><span>Pago com</span><select id="cp-forma"><option value="pix">Pix</option><option value="dinheiro">Dinheiro da gaveta</option><option value="cartao">Cartão</option></select></label></div>
        <p class="err" id="cp-err" hidden></p>
        <div class="actions" style="justify-content:space-between;align-items:center"><span class="muted" id="cp-tot"></span><button class="btn primary" data-act="carga">Registrar carga</button></div></div></section>`;
  }

  function vFiado() {
    const g = {};
    fiadoAberto().forEach((p) => { (g[p.cliente_id] = g[p.cliente_id] || []).push(p); });
    const rows = Object.entries(g).map(([cid, ps]) => { const velho = ps.reduce((m, p) => (p.entregue_em < m ? p.entregue_em : m), ps[0].entregue_em); return { c: cli(cid), cid, ps, total: ps.reduce((s, p) => s + totalPedido(p), 0), dias: diasDesde(velho) }; }).sort((a, b) => b.dias - a.dias);
    const tot = rows.reduce((s, r) => s + r.total, 0);
    return `<div class="head"><div><h1>Fiado</h1><p class="muted">Quem deve, quanto e desde quando. ${fmt(tot)} na rua com ${rows.length} cliente${rows.length === 1 ? '' : 's'}.</p></div></div>
    <section class="panel"><div class="tbl-wrap"><table><thead><tr><th>Cliente</th><th>Compras em aberto</th><th class="r">Desde</th><th class="r">Deve</th><th></th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><strong>${esc(r.c.nome)}</strong><br><small class="muted">${esc(r.c.telefone)}</small></td><td>${r.ps.map((p) => `${dataBR(p.entregue_em)} ${tags(p)}`).join('<br>')}</td>
      <td class="r"><span class="chip ${r.dias > 30 ? 'bad' : r.dias > 15 ? 'warn' : 'st-novo'}">${r.dias} dia${r.dias === 1 ? '' : 's'}</span></td><td class="r"><b>${fmt(r.total)}</b></td>
      <td class="r" style="white-space:nowrap">${r.c.telefone ? `<a class="btn sm" href="${linkWhatsApp(r.c.telefone, cobranca(r.c, r.total))}" target="_blank" rel="noopener">WhatsApp</a> ` : ''}<button class="btn sm" data-act="copiar-cob" data-id="${r.cid}">Copiar cobrança</button> <button class="btn sm primary" data-act="receber" data-id="${r.cid}">Receber</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Ninguém devendo. Quando um pedido for pago como fiado, ele aparece aqui.</td></tr>'}
    </tbody></table></div></section>`;
  }
  const cobranca = (c, t) => `Olá, ${c.nome.split(' ')[0]}! Aqui é do ${D().deposito.nome}. Passando para lembrar do valor de ${fmt(t)} que ficou pendente. Pode pagar no Pix ou com o entregador na próxima entrega. Obrigado!`;

  function vGasDoPovo() {
    const todos = D().pedidos.filter((p) => p.pagamento === 'gasdopovo' && p.status === 'entregue').sort((a, b) => b.entregue_em.localeCompare(a.entregue_em));
    const lista = todos.filter((p) => ui.valesFiltro === 'todos' || p.vale_status === ui.valesFiltro);
    const pend = todos.filter((p) => p.vale_status === 'pendente'), mesAtual = hoje().slice(0, 7), mes = todos.filter((p) => diaLocal(p.entregue_em).slice(0, 7) === mesAtual);
    const vv = Number(D().deposito.vale_valor);
    return `<div class="head"><div><h1>Gás do Povo</h1><p class="muted">Cada recarga gratuita é paga pela Caixa depois. Registre o código do vale e marque quando o repasse cair na conta.</p></div>
      ${dono() ? `<label class="field"><span>Valor do repasse por vale</span><input type="number" id="gp-valor" step="0.01" min="0" value="${vv}" style="width:150px"></label>` : ''}</div>
    <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))">
      <div class="kpi"><span>A receber</span><b>${fmt(pend.length * vv)}</b><small>${pend.length} vales pendentes</small></div>
      <div class="kpi"><span>Vales este mês</span><b>${mes.length}</b><small>${fmt(mes.length * vv)} em recargas</small></div>
      <div class="kpi"><span>Já recebidos</span><b>${todos.length - pend.length}</b><small>conferidos com o extrato</small></div>
    </div>
    <p class="note">Confira se o valor do repasse está igual ao que a Caixa paga no seu estado. Regra aplicada pelo sistema: 1 botijão P13 por vale, com código obrigatório.</p>
    <div class="filters">${[['pendente', 'Pendentes'], ['repassado', 'Recebidos'], ['todos', 'Todos']].map(([k, v]) => `<button data-act="vfiltro" data-v="${k}" aria-pressed="${ui.valesFiltro === k}">${v}</button>`).join('')}</div>
    <section class="panel"><div class="panel-h"><label class="check"><input type="checkbox" id="gp-all"> Selecionar todos os pendentes</label><button class="btn primary sm" data-act="vales-ok">Marcar como recebidos da Caixa</button></div>
    <div class="tbl-wrap"><table><thead><tr><th></th><th>Data</th><th>Código do vale</th><th>Cliente</th><th>Entregador</th><th class="r">Situação</th></tr></thead><tbody>
    ${lista.map((p) => `<tr><td>${p.vale_status === 'pendente' ? `<input type="checkbox" class="gp-sel" value="${p.id}" aria-label="Selecionar vale ${esc(p.vale_codigo)}">` : ''}</td><td>${dataBR(p.entregue_em)}</td><td class="num"><b>${esc(p.vale_codigo || 'sem código')}</b></td><td>${esc(cli(p.cliente_id).nome)}</td><td>${esc(p.entregador_id ? nomeMembro(p.entregador_id) : 'Balcão')}</td>
      <td class="r">${p.vale_status === 'pendente' ? `<span class="chip warn">${diasDesde(p.entregue_em)} dias aguardando</span>` : '<span class="chip ok">Recebido</span>'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Nenhum vale neste filtro.</td></tr>'}
    </tbody></table></div></section>`;
  }

  function vRecompra() {
    const all = previsoes(), lista = ui.recTodos ? all : all.filter((x) => x.faltam <= 3);
    const grupo = (x) => x.faltam < 0 ? ['bad', `Atrasado ${-x.faltam} dia${x.faltam === -1 ? '' : 's'}`] : x.faltam === 0 ? ['warn', 'Acaba hoje'] : x.faltam === 1 ? ['warn', 'Acaba amanhã'] : ['st-novo', `Em ${x.faltam} dias`];
    const nome = D().deposito.nome;
    return `<div class="head"><div><h1>Recompra</h1><p class="muted">O sistema aprende de quanto em quanto tempo cada cliente compra e avisa quando o gás ou a água deve estar acabando.</p></div>
      <label class="check"><input type="checkbox" id="rc-todos" ${ui.recTodos ? 'checked' : ''}> Mostrar todos os clientes</label></div>
    <section class="panel"><div class="tbl-wrap"><table><thead><tr><th>Cliente</th><th>Produto</th><th class="r">Última compra</th><th class="r">Costuma comprar a cada</th><th class="r">Previsão</th><th></th></tr></thead><tbody>
    ${lista.slice(0, 200).map((x) => { const g = grupo(x), msg = mensagemRecompra(nome, x.cliente, x.produto), k = `${x.cliente.id}|${x.produto.id}`;
      return `<tr><td><strong>${esc(x.cliente.nome)}</strong><br><small class="muted">${esc(x.cliente.telefone)}</small></td><td><span class="tag">${esc(x.produto.codigo)}</span></td><td class="r">${diaBR(x.ultima).slice(0, 5)}</td><td class="r">${x.ciclo} dias${x.compras < 2 ? ' <small class="muted">(padrão)</small>' : ''}</td>
      <td class="r"><span class="chip ${g[0]}">${g[1]}</span></td>
      <td class="r" style="white-space:nowrap">${x.avisado ? '<span class="chip ok">Avisado hoje</span> ' : `${x.cliente.telefone ? `<a class="btn sm" href="${linkWhatsApp(x.cliente.telefone, msg)}" target="_blank" rel="noopener" data-avisar="${k}">WhatsApp</a> ` : ''}<button class="btn sm" data-act="copiar-rec" data-id="${k}">Copiar</button> `}<button class="btn sm primary" data-act="novo-pedido" data-cid="${x.cliente.id}" data-prod="${x.produto.id}">Criar pedido</button></td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">Ninguém para avisar nos próximos 3 dias.</td></tr>'}
    </tbody></table></div></section>`;
  }

  // ---------- modais ----------
  function modalEntrega(id) {
    const p = D().pedidos.find((x) => x.id === id), c = cli(p.cliente_id);
    abrirModal(`<h2>Concluir pedido #${p.numero}</h2>
      <p class="muted" style="margin:0">${esc(c.nome)} · ${tags(p)} · <b class="num">${fmt(totalPedido(p))}</b></p>
      <label class="field"><span>Como o cliente pagou</span><select id="m-forma">${['dinheiro', 'pix', 'cartao', 'fiado', 'gasdopovo'].map((k) => `<option value="${k}" ${k === p.pagamento ? 'selected' : ''}>${FORMAS[k]}</option>`).join('')}</select></label>
      <label class="field" id="m-vale-w"><span>Código do vale Gás do Povo</span><input type="text" id="m-vale" inputmode="numeric" value="${esc(p.vale_codigo || '')}" placeholder="Ex.: 48213307"></label>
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

  function modalNovoPedido(pre = {}) {
    const c0 = pre.clienteId ? cli(pre.clienteId) : null;
    const qtd = {}; D().produtos.forEach((p) => (qtd[p.id] = 0));
    if (pre.prodId) qtd[pre.prodId] = D().pedidos.filter((p) => p.cliente_id === pre.clienteId).flatMap((p) => p.itens).filter((i) => i.produto_id === pre.prodId).pop()?.qtd || 1;
    abrirModal(`<h2>Novo pedido</h2>
      <label class="field"><span>Buscar cliente (nome ou telefone)</span><input type="search" id="n-busca" list="n-lista" placeholder="Comece a digitar…" autocomplete="off">
        <datalist id="n-lista">${D().clientes.slice(-500).map((c) => `<option value="${esc(c.nome)} · ${esc(c.telefone)}"></option>`).join('')}</datalist></label>
      <div class="grid2">
        <label class="field"><span>Nome</span><input type="text" id="n-nome" maxlength="80" value="${esc(c0?.nome || '')}"></label>
        <label class="field"><span>Telefone</span><input type="tel" id="n-tel" value="${esc(c0?.telefone || '')}"></label>
        <label class="field"><span>Endereço</span><input type="text" id="n-end" value="${esc(c0?.endereco || '')}"></label>
        <label class="field"><span>Bairro</span><input type="text" id="n-bairro" value="${esc(c0?.bairro || '')}"></label>
      </div>
      <div class="items-pick">${D().produtos.map((p) => `<div class="item-line"><div><span class="tag">${esc(p.codigo)}</span> ${esc(p.nome)} <span class="muted num">${fmt(p.preco)}</span>${p.cheios <= 0 ? ' <span class="chip bad">sem estoque</span>' : ''}</div>
        <div class="step"><button type="button" data-q="${p.id}" data-d="-1" aria-label="Menos">−</button><output id="q-${p.id}">${qtd[p.id]}</output><button type="button" data-q="${p.id}" data-d="1" aria-label="Mais">+</button></div></div>`).join('')}</div>
      <label class="check"><input type="checkbox" id="n-troca" checked> Cliente devolve o vasilhame vazio (troca)</label>
      <div class="grid3">
        <label class="field"><span>Canal</span><select id="n-canal">${['telefone', 'whatsapp', 'balcao'].map((k) => `<option value="${k}">${CANAIS[k]}</option>`).join('')}</select></label>
        <label class="field"><span>Pagamento</span><select id="n-pag">${['dinheiro', 'pix', 'cartao', 'fiado', 'gasdopovo'].map((k) => `<option value="${k}">${FORMAS[k]}</option>`).join('')}</select></label>
        <label class="field"><span>Entregador</span><select id="n-ent"><option value="">Definir depois</option>${entregadores().map((e) => `<option value="${e.user_id}">${esc(e.nome)}</option>`).join('')}</select></label>
      </div>
      <label class="field" id="n-vale-w" hidden><span>Código do vale Gás do Povo</span><input type="text" id="n-vale" inputmode="numeric" placeholder="Pode preencher na entrega"></label>
      <label class="field"><span>Observação</span><input type="text" id="n-obs" maxlength="200" placeholder="Ex.: troco para R$ 100, portão azul"></label>
      <p class="err" id="m-err" hidden></p>
      <div class="actions" style="align-items:center"><span class="total-line num" id="n-total" style="margin-right:auto"></span><button class="btn ghost" data-fechar>Cancelar</button><button class="btn primary" id="n-ok">Salvar pedido</button></div>`, () => {
      const tot = () => ($('#n-total').textContent = 'Total ' + fmt(D().produtos.reduce((s, p) => s + qtd[p.id] * p.preco, 0)));
      $$('[data-q]').forEach((b) => (b.onclick = () => { const id = b.dataset.q; qtd[id] = Math.min(20, Math.max(0, qtd[id] + Number(b.dataset.d))); $('#q-' + id).textContent = qtd[id]; tot(); }));
      tot();
      $('#n-busca').oninput = (e) => {
        const c = D().clientes.find((x) => `${x.nome} · ${x.telefone}` === e.target.value);
        if (c) { $('#n-nome').value = c.nome; $('#n-tel').value = c.telefone; $('#n-end').value = c.endereco; $('#n-bairro').value = c.bairro; }
      };
      const pg = $('#n-pag'); pg.onchange = () => ($('#n-vale-w').hidden = pg.value !== 'gasdopovo');
      $('#n-ok').onclick = (e) => executar(e.currentTarget, async () => {
        const cliente = { nome: $('#n-nome').value.trim(), telefone: $('#n-tel').value.trim(), endereco: $('#n-end').value.trim(), bairro: $('#n-bairro').value.trim(), troca: $('#n-troca').checked };
        const itens = D().produtos.filter((p) => qtd[p.id] > 0).map((p) => ({ produto_id: p.id, qtd: qtd[p.id] }));
        if (!cliente.nome || !cliente.endereco) throw new Error('Preencha nome e endereço para o entregador achar o cliente.');
        if (!itens.length) throw new Error('Escolha pelo menos um produto.');
        if (pg.value === 'gasdopovo') { const er = validaGasDoPovo(itens, D().produtos); if (er) throw new Error(er); }
        const p = await rpc('criar_pedido', { dep: D().deposito.id, cliente, itens, canal: $('#n-canal').value, pagamento: pg.value,
          entregador: $('#n-ent').value || null, obs: $('#n-obs').value.trim(), vale: $('#n-vale').value.trim() || null });
        fecharModal(); toast(`Pedido #${p.numero} salvo`); await ctx.recarregar();
      });
    });
  }

  function modalCliente(id) {
    const c = cli(id);
    const hist = D().pedidos.filter((p) => p.cliente_id === id && p.status !== 'cancelado').sort((a, b) => b.criado_em.localeCompare(a.criado_em));
    const gasto = hist.filter((p) => p.status === 'entregue').reduce((s, p) => s + totalPedido(p), 0);
    const deve = hist.filter((p) => p.pagamento === 'fiado' && !p.pago && p.status === 'entregue').reduce((s, p) => s + totalPedido(p), 0);
    abrirModal(`<div class="split"><h2>${esc(c.nome)}</h2><button class="btn sm primary" data-act="novo-pedido" data-cid="${c.id}">Novo pedido</button></div>
      <div class="grid3"><div class="kpi"><span>Compras</span><b>${hist.length}</b></div><div class="kpi"><span>Total gasto</span><b>${fmt(gasto)}</b></div><div class="kpi"><span>Fiado</span><b style="color:${deve ? 'var(--bad)' : 'inherit'}">${fmt(deve)}</b></div></div>
      <div class="grid2">
        <label class="field"><span>Nome</span><input type="text" id="c-nome" maxlength="80" value="${esc(c.nome)}"></label>
        <label class="field"><span>Telefone</span><input type="tel" id="c-tel" value="${esc(c.telefone)}"></label>
        <label class="field"><span>Endereço</span><input type="text" id="c-end" value="${esc(c.endereco)}"></label>
        <label class="field"><span>Bairro</span><input type="text" id="c-bairro" value="${esc(c.bairro)}"></label>
      </div>
      <label class="field"><span>Observação</span><input type="text" id="c-obs" maxlength="200" value="${esc(c.obs || '')}" placeholder="Ex.: cachorro bravo, deixar na portaria"></label>
      <div class="panel"><div class="tbl-wrap"><table><thead><tr><th>Data</th><th>Itens</th><th>Pagamento</th><th class="r">Valor</th></tr></thead><tbody>
      ${hist.slice(0, 8).map((p) => `<tr><td>${dataBR(p.criado_em)}</td><td>${tags(p)}</td><td>${FORMAS[p.pagamento]}${p.pagamento === 'fiado' && !p.pago ? ' <span class="chip bad">em aberto</span>' : ''}</td><td class="r">${fmt(totalPedido(p))}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Sem compras ainda.</td></tr>'}
      </tbody></table></div></div>
      <p class="err" id="m-err" hidden></p>
      <div class="actions"><button class="btn ghost" data-fechar>Fechar</button><button class="btn primary" id="c-ok">Salvar cliente</button></div>`, () => {
      $('#c-ok').onclick = (e) => executar(e.currentTarget, async () => {
        const nome = $('#c-nome').value.trim(); if (!nome) throw new Error('O nome não pode ficar vazio.');
        await atualizar('clientes', c.id, { nome, telefone: $('#c-tel').value.trim(), endereco: $('#c-end').value.trim(), bairro: $('#c-bairro').value.trim(), obs: $('#c-obs').value.trim() });
        fecharModal(); toast('Cliente salvo'); await ctx.recarregar();
      });
    });
  }

  function modalReceberFiado(cid) {
    const c = cli(cid), itens = fiadoAberto().filter((p) => p.cliente_id === cid), total = itens.reduce((s, p) => s + totalPedido(p), 0);
    abrirModal(`<h2>Receber fiado</h2><p style="margin:0">${esc(c.nome)} está pagando <b class="num">${fmt(total)}</b> (${itens.length} compra${itens.length > 1 ? 's' : ''}).</p>
      <label class="field"><span>Recebido em</span><select id="f-forma"><option value="dinheiro">Dinheiro</option><option value="pix">Pix</option><option value="cartao">Cartão</option></select></label>
      <p class="err" id="m-err" hidden></p>
      <div class="actions"><button class="btn ghost" data-fechar>Voltar</button><button class="btn primary" id="f-ok">Confirmar recebimento</button></div>`, () => {
      $('#f-ok').onclick = (e) => executar(e.currentTarget, async () => {
        await rpc('receber_fiado', { cliente: cid, forma: $('#f-forma').value });
        fecharModal(); toast('Fiado recebido e lançado no caixa'); await ctx.recarregar();
      });
    });
  }

  // ---------- montagem ----------
  const ABAS = { hoje: vHoje, pedidos: vPedidos, acerto: vAcerto, caixa: vCaixa, clientes: vClientes, mapa: () => vMapa(ctx),
    estoque: vEstoque, fiado: vFiado, gasdopovo: vGasDoPovo, recompra: vRecompra, equipe: () => vEquipe(ctx) };

  function html() {
    const badge = (n, hot) => (n ? `<span class="badge ${hot ? 'hot' : ''}">${n}</span>` : '');
    const ab = abertos(), emRota = entregadores().filter((e) => e.expediente_ativo).length;
    const nav = [
      ['Dia a dia', [['hoje', 'Hoje', ''], ['pedidos', 'Pedidos', badge(ab.filter((p) => p.status === 'novo').length, true)], ['acerto', 'Entregadores', ''], ['mapa', 'Mapa', badge(emRota)], ['caixa', 'Caixa', ''], ['clientes', 'Clientes', '']]],
      ['Controle', [['estoque', 'Estoque', badge(estoqueBaixo().length, true)], ['fiado', 'Fiado', badge(new Set(fiadoAberto().map((p) => p.cliente_id)).size)], ['gasdopovo', 'Gás do Povo', badge(valesPend().length)], ['recompra', 'Recompra', badge(recompraHoje().length, true)], ['equipe', 'Equipe', '']]],
    ];
    if (!ABAS[ui.aba]) ui.aba = 'hoje';
    return `<div class="shell"><nav class="nav" aria-label="Seções">${nav.map((g) => `<div class="grp"><span>${g[0]}</span></div>${g[1].map((a) => `<button data-aba="${a[0]}" ${ui.aba === a[0] ? 'aria-current="page"' : ''}><span>${a[1]}</span>${a[2]}</button>`).join('')}`).join('')}</nav>
      <main>${ABAS[ui.aba]()}</main></div>`;
  }

  function montar() {
    const cx = $('#cx-data'); if (cx) cx.onchange = () => { ui.caixaDia = cx.value || hoje(); ctx.render(); };
    const cb = $('#cl-busca'); if (cb) cb.oninput = () => { ui.busca = cb.value; $('#cl-lista').innerHTML = listaClientes(cb.value); };
    const gv = $('#gp-valor'); if (gv) gv.onchange = () => executar(gv, async () => { await atualizar('depositos', D().deposito.id, { vale_valor: Math.max(0, Number(gv.value) || 0) }); toast('Valor do repasse salvo'); await ctx.recarregar(); });
    const ga = $('#gp-all'); if (ga) ga.onchange = () => $$('.gp-sel').forEach((x) => (x.checked = ga.checked));
    const rt = $('#rc-todos'); if (rt) rt.onchange = () => { ui.recTodos = rt.checked; ctx.render(); };
    $$('[data-prod]').forEach((i) => (i.onchange = () => executar(i, async () => { await atualizar('produtos', i.dataset.prod, { [i.dataset.k]: Math.max(0, Number(i.value) || 0) }); toast('Produto atualizado'); await ctx.recarregar(); })));
    const cp = $('#cp-prod');
    if (cp) {
      const upd = () => ($('#cp-tot').textContent = 'Saída no caixa: ' + fmt((Number($('#cp-qtd').value) || 0) * (Number($('#cp-custo').value) || 0)));
      cp.onchange = () => { $('#cp-custo').value = prod(cp.value).custo; upd(); }; $('#cp-qtd').oninput = upd; $('#cp-custo').oninput = upd; upd();
    }
    if (ui.aba === 'mapa') montarMapa(ctx);
    if (ui.aba === 'equipe') montarEquipe(ctx);
  }

  async function aoClicar(e) {
    const av = e.target.closest('[data-avisar]');
    if (av) { const [cid, pid] = av.dataset.avisar.split('|'); marcarAvisado(cid, pid); return; }
    const aba = e.target.closest('[data-aba]');
    if (aba) { ui.aba = aba.dataset.aba; ui.armado = null; try { localStorage.setItem('df-aba', ui.aba); } catch {} fecharModal(); ctx.render(); window.scrollTo(0, 0); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, id = b.dataset.id;
    if (a !== 'cancelar') ui.armado = null;
    switch (a) {
      case 'filtro': ui.filtro = b.dataset.v; ctx.render(); break;
      case 'vfiltro': ui.valesFiltro = b.dataset.v; ctx.render(); break;
      case 'novo-pedido': modalNovoPedido({ clienteId: b.dataset.cid, prodId: b.dataset.prod }); break;
      case 'entregar': modalEntrega(id); break;
      case 'cancelar': ui.armado = id; ctx.render(); break;
      case 'cancelar-ok': await executar(b, async () => { await rpc('cancelar_pedido', { pedido: id }); toast('Pedido cancelado'); await ctx.recarregar(); }); break;
      case 'cli': modalCliente(id); break;
      case 'receber': modalReceberFiado(id); break;
      case 'copiar-cob': { const c = cli(id), t = fiadoAberto().filter((p) => p.cliente_id === id).reduce((s, p) => s + totalPedido(p), 0); copiar(cobranca(c, t)); break; }
      case 'copiar-rec': { const [cid, pid] = id.split('|'); copiar(mensagemRecompra(D().deposito.nome, cli(cid), prod(pid))); marcarAvisado(cid, pid); break; }
      case 'acertar': await executar(b, async () => {
        const v = Number($('#ac-' + id).value) || 0;
        const esperado = await rpc('registrar_acerto', { dep: D().deposito.id, entregador: id, dia: hoje(), valor: v });
        toast(Number(esperado) === v ? 'Acerto confere' : `Acerto salvo com diferença de ${fmt(v - esperado)}`); await ctx.recarregar(); }); break;
      case 'saida': await executar(b, async () => {
        const desc = $('#s-desc').value.trim(), v = Number($('#s-val').value);
        if (!desc || !(v > 0)) throw new Error('Informe a descrição e um valor maior que zero.');
        await inserir('movimentos', { deposito_id: D().deposito.id, tipo: 'saida', forma: $('#s-forma').value, valor: v, descricao: desc, categoria: $('#s-cat').value });
        ui.caixaDia = hoje(); toast('Saída lançada'); await ctx.recarregar(); }, 's-err'); break;
      case 'carga': await executar(b, async () => {
        const q = Math.floor(Number($('#cp-qtd').value)), c = Number($('#cp-custo').value);
        await rpc('registrar_carga', { produto: $('#cp-prod').value, qtd: q, custo: c, forma: $('#cp-forma').value });
        toast(`${q} cheios entraram no estoque`); await ctx.recarregar(); }, 'cp-err'); break;
      case 'vales-ok': { const sel = $$('.gp-sel:checked').map((x) => x.value); if (!sel.length) { toast('Selecione os vales que caíram na conta'); return; }
        await executar(b, async () => { const n = await rpc('marcar_vales_repassados', { pedidos_ids: sel }); toast(`${n} vale(s) marcados como recebidos`); await ctx.recarregar(); }); break; }
    }
  }

  async function marcarAvisado(cid, pid) {
    const c = cli(cid);
    try { await atualizar('clientes', cid, { avisos: { ...(c.avisos || {}), [pid]: hoje() } }); await ctx.recarregar(); } catch (e) { toast(e.message); }
  }

  async function aoMudar(e) {
    const s = e.target.closest('[data-atribuir]'); if (!s || !s.value) return;
    await executar(s, async () => { await rpc('atribuir_pedido', { pedido: s.dataset.atribuir, entregador: s.value }); toast(`Pedido saiu com ${nomeMembro(s.value)}`); await ctx.recarregar(); });
  }

  return { html, montar, aoClicar, aoMudar, get aba() { return ui.aba; } };
}
