import { describe, it, expect } from 'vitest';
import { totalPedido, diaLocal, caixaDoDia, acertoDe, previsoesRecompra, validaGasDoPovo, mensagemRecompra, linkWhatsApp } from './regras.js';

const P13 = { id: 'p13', codigo: 'P13', nome: 'Gás de cozinha 13 kg', ciclo_dias: 35 };
const AGUA = { id: 'a20', codigo: '20 L', nome: 'Água mineral 20 L', ciclo_dias: 8 };
const produtos = [P13, AGUA];
const ped = (o) => ({ status: 'entregue', pago: true, recolheu: 0, itens: [{ produto_id: 'p13', qtd: 1, preco: 110 }], ...o });

describe('diaLocal', () => {
  it('23:30 de Brasília conta no próprio dia, não no dia UTC', () => {
    expect(diaLocal(new Date('2026-10-30T02:30:00Z'))).toBe('2026-10-29');
  });
  it('aceita texto ISO vindo do banco', () => {
    expect(diaLocal('2026-10-29T15:00:00+00:00')).toBe('2026-10-29');
  });
});

describe('totalPedido', () => {
  it('soma qtd × preço de cada item', () => {
    expect(totalPedido({ itens: [{ qtd: 2, preco: 14 }, { qtd: 1, preco: 110 }] })).toBe(138);
  });
});

describe('caixaDoDia', () => {
  const dia = '2026-10-29';
  const pedidos = [
    ped({ pagamento: 'dinheiro', entregue_em: '2026-10-29T13:00:00Z' }),
    ped({ pagamento: 'pix', entregue_em: '2026-10-29T14:00:00Z' }),
    ped({ pagamento: 'fiado', pago: false, entregue_em: '2026-10-29T15:00:00Z' }),
    ped({ pagamento: 'gasdopovo', entregue_em: '2026-10-29T16:00:00Z' }),
    ped({ pagamento: 'dinheiro', entregue_em: '2026-10-30T13:00:00Z' }),
    ped({ pagamento: 'dinheiro', status: 'rota', entregue_em: null }),
  ];
  const movimentos = [
    { tipo: 'saida', forma: 'dinheiro', valor: 60, criado_em: '2026-10-29T12:00:00Z' },
    { tipo: 'entrada', forma: 'pix', valor: 220, criado_em: '2026-10-29T18:00:00Z' },
    { tipo: 'entrada', forma: 'repasse', valor: 105, criado_em: '2026-10-29T19:00:00Z' },
  ];
  const cx = caixaDoDia(pedidos, movimentos, dia);
  it('separa por forma e soma entradas avulsas', () => {
    expect(cx.f).toEqual({ dinheiro: 110, pix: 330, cartao: 0, repasse: 105 });
    expect(cx.entradas).toBe(545);
  });
  it('fiado e vale não entram no caixa do dia', () => {
    expect(cx.fiado).toBe(110);
    expect(cx.nVales).toBe(1);
  });
  it('saldo e dinheiro esperado na gaveta descontam as saídas', () => {
    expect(cx.saidas).toBe(60);
    expect(cx.saldo).toBe(485);
    expect(cx.gaveta).toBe(50);
  });
});

describe('acertoDe', () => {
  it('soma o que o entregador recebeu no dia e os vazios', () => {
    const pedidos = [
      ped({ entregador_id: 'e1', pagamento: 'dinheiro', recolheu: 1, entregue_em: '2026-10-29T13:00:00Z' }),
      ped({ entregador_id: 'e1', pagamento: 'gasdopovo', recolheu: 1, entregue_em: '2026-10-29T14:00:00Z' }),
      ped({ entregador_id: 'e2', pagamento: 'dinheiro', entregue_em: '2026-10-29T14:00:00Z' }),
      ped({ entregador_id: 'e1', status: 'rota', pagamento: 'pix', entregue_em: null }),
    ];
    const a = acertoDe(pedidos, [], 'e1', '2026-10-29');
    expect(a.dinheiro).toBe(110);
    expect(a.vales).toBe(1);
    expect(a.cascos).toBe(2);
    expect(a.emRota).toBe(1);
    expect(a.pedidos).toHaveLength(2);
    expect(a.acerto).toBeNull();
  });
});

describe('previsoesRecompra', () => {
  const agora = new Date('2026-03-30T12:00:00Z');
  it('usa o ciclo médio das compras do cliente', () => {
    const pedidos = ['2026-01-01', '2026-01-31', '2026-03-02'].map((d) => ped({ cliente_id: 'c1', pagamento: 'pix', entregue_em: d + 'T12:00:00Z', criado_em: d + 'T11:00:00Z' }));
    const [x] = previsoesRecompra([{ id: 'c1', nome: 'Maria', avisos: {} }], pedidos, produtos, agora);
    expect(x.ciclo).toBe(30);
    expect(x.prevista).toBe('2026-04-01');
    expect(x.faltam).toBe(2);
  });
  it('cliente com uma compra usa o ciclo do produto', () => {
    const pedidos = [ped({ cliente_id: 'c1', pagamento: 'pix', entregue_em: '2026-03-25T12:00:00Z', criado_em: '2026-03-25T11:00:00Z', itens: [{ produto_id: 'a20', qtd: 2, preco: 14 }] })];
    const [x] = previsoesRecompra([{ id: 'c1', nome: 'Maria', avisos: {} }], pedidos, produtos, agora);
    expect(x.ciclo).toBe(8);
    expect(x.produto.id).toBe('a20');
  });
  it('ignora cliente com pedido do mesmo produto em aberto', () => {
    const pedidos = [
      ped({ cliente_id: 'c1', pagamento: 'pix', entregue_em: '2026-03-01T12:00:00Z', criado_em: '2026-03-01T11:00:00Z' }),
      ped({ cliente_id: 'c1', pagamento: 'pix', status: 'novo', entregue_em: null, criado_em: '2026-03-29T11:00:00Z' }),
    ];
    expect(previsoesRecompra([{ id: 'c1', nome: 'Maria', avisos: {} }], pedidos, produtos, agora)).toHaveLength(0);
  });
  it('marca quem já foi avisado hoje', () => {
    const pedidos = [ped({ cliente_id: 'c1', pagamento: 'pix', entregue_em: '2026-02-20T12:00:00Z', criado_em: '2026-02-20T11:00:00Z' })];
    const [x] = previsoesRecompra([{ id: 'c1', nome: 'Maria', avisos: { p13: '2026-03-30' } }], pedidos, produtos, agora);
    expect(x.avisado).toBe(true);
  });
});

describe('validaGasDoPovo', () => {
  it('aceita exatamente 1 P13', () => {
    expect(validaGasDoPovo([{ produto_id: 'p13', qtd: 1 }], produtos)).toBe('');
  });
  it('recusa 2 botijões ou outro produto junto', () => {
    expect(validaGasDoPovo([{ produto_id: 'p13', qtd: 2 }], produtos)).toMatch(/1 botijão P13/);
    expect(validaGasDoPovo([{ produto_id: 'p13', qtd: 1 }, { produto_id: 'a20', qtd: 1 }], produtos)).toMatch(/1 botijão P13/);
  });
});

describe('mensagens', () => {
  it('link de WhatsApp com DDI 55', () => {
    expect(linkWhatsApp('(21) 98811-2040', 'oi')).toBe('https://wa.me/5521988112040?text=oi');
  });
  it('mensagem de recompra usa primeiro nome e nome do depósito', () => {
    expect(mensagemRecompra('Depósito Modelo', { nome: 'Maria Souza' }, P13)).toBe(
      'Olá, Maria! Aqui é do Depósito Modelo. Pelas nossas contas o seu gás de cozinha 13 kg deve estar acabando. Quer que a gente já leve um? É só responder esta mensagem.');
  });
});
