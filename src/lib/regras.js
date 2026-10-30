// Regras de negócio puras (sem banco, sem tela). Portadas do protótipo.

const FUSO = 'America/Sao_Paulo';
const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Dia (YYYY-MM-DD) no horário de Brasília. */
export const diaLocal = (d) => fmtDia.format(new Date(d));

const diaParaMs = (dia) => Date.parse(dia + 'T00:00:00Z');
const diasEntre = (a, b) => Math.round((diaParaMs(b) - diaParaMs(a)) / 86400000);
const somarDias = (dia, n) => new Date(diaParaMs(dia) + n * 86400000).toISOString().slice(0, 10);

export const totalPedido = (p) => (p.itens || []).reduce((s, i) => s + i.qtd * Number(i.preco), 0);
export const qtdPedido = (p) => (p.itens || []).reduce((s, i) => s + i.qtd, 0);

export function caixaDoDia(pedidos, movimentos, dia) {
  const ped = pedidos.filter((p) => p.status === 'entregue' && p.entregue_em && diaLocal(p.entregue_em) === dia);
  const f = { dinheiro: 0, pix: 0, cartao: 0, repasse: 0 };
  let fiado = 0, nVales = 0;
  for (const p of ped) {
    const t = totalPedido(p);
    if (p.pagamento in f) f[p.pagamento] += t;
    else if (p.pagamento === 'fiado') fiado += t;
    else if (p.pagamento === 'gasdopovo') nVales++;
  }
  const movs = movimentos.filter((m) => diaLocal(m.criado_em) === dia);
  for (const m of movs) if (m.tipo === 'entrada') f[m.forma] += Number(m.valor);
  const saidas = movs.filter((m) => m.tipo === 'saida').reduce((s, m) => s + Number(m.valor), 0);
  const saidaDinheiro = movs.filter((m) => m.tipo === 'saida' && m.forma === 'dinheiro').reduce((s, m) => s + Number(m.valor), 0);
  const entradas = f.dinheiro + f.pix + f.cartao + f.repasse;
  return { pedidos: ped, movimentos: movs, f, fiado, nVales, entradas, saidas, saldo: entradas - saidas, gaveta: f.dinheiro - saidaDinheiro };
}

export function acertoDe(pedidos, acertos, entregadorId, dia) {
  const ped = pedidos.filter((p) => p.status === 'entregue' && p.entregador_id === entregadorId && p.entregue_em && diaLocal(p.entregue_em) === dia);
  const r = { pedidos: ped, dinheiro: 0, pix: 0, cartao: 0, fiado: 0, vales: 0, cascos: 0 };
  for (const p of ped) {
    if (p.pagamento === 'gasdopovo') r.vales++; else r[p.pagamento] += totalPedido(p);
    r.cascos += p.recolheu || 0;
  }
  r.acerto = acertos.find((a) => a.entregador_id === entregadorId && a.dia === dia) || null;
  r.emRota = pedidos.filter((p) => p.status === 'rota' && p.entregador_id === entregadorId).length;
  return r;
}

export function previsoesRecompra(clientes, pedidos, produtos, agora = new Date()) {
  const hoje = diaLocal(agora);
  const out = [];
  for (const c of clientes) {
    const compras = pedidos.filter((p) => p.cliente_id === c.id && p.status !== 'cancelado');
    for (const pr of produtos) {
      const tem = compras.filter((p) => (p.itens || []).some((i) => i.produto_id === pr.id));
      if (!tem.length || tem.some((p) => p.status === 'novo' || p.status === 'rota')) continue;
      const dias = tem.map((p) => diaLocal(p.entregue_em || p.criado_em)).sort();
      let ciclo = pr.ciclo_dias;
      if (dias.length >= 2) {
        let soma = 0;
        for (let k = 1; k < dias.length; k++) soma += diasEntre(dias[k - 1], dias[k]);
        ciclo = Math.max(2, Math.round(soma / (dias.length - 1)));
      }
      const ultima = dias[dias.length - 1];
      const prevista = somarDias(ultima, ciclo);
      out.push({ cliente: c, produto: pr, ultima, ciclo, prevista, faltam: diasEntre(hoje, prevista), compras: dias.length,
        avisado: (c.avisos || {})[pr.id] === hoje });
    }
  }
  return out.sort((a, b) => a.faltam - b.faltam);
}

export function validaGasDoPovo(itens, produtos) {
  const it = itens.filter((i) => i.qtd > 0);
  const p13 = produtos.find((p) => p.codigo === 'P13');
  if (it.length !== 1 || !p13 || it[0].produto_id !== p13.id || it[0].qtd !== 1) {
    return 'O Gás do Povo cobre só 1 botijão P13 por entrega. Separe os outros itens em outro pedido.';
  }
  return '';
}

export function mensagemRecompra(nomeDeposito, cliente, produto) {
  const nome = String(cliente.nome || '').trim().split(/\s+/)[0];
  return `Olá, ${nome}! Aqui é do ${nomeDeposito}. Pelas nossas contas o seu ${produto.nome.toLowerCase()} deve estar acabando. Quer que a gente já leve um? É só responder esta mensagem.`;
}

export function linkWhatsApp(tel, texto) {
  let d = String(tel || '').replace(/\D/g, '');
  if (d.length <= 11) d = '55' + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}
