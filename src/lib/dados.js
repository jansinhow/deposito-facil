// Acesso ao Supabase: leitura do depósito, chamadas de função e tempo real.
import { supabase } from './supabase.js';

const PAGINA = 1000;
const MENSAGENS = {
  'Invalid login credentials': 'E-mail ou senha incorretos.',
  'Email not confirmed': 'Confirme seu e-mail pelo link que enviamos antes de entrar.',
  'User already registered': 'Já existe uma conta com esse e-mail. Use "Entrar".',
  'Password should be at least 6 characters': 'A senha precisa ter pelo menos 6 caracteres.',
};
export const traduzir = (e) => {
  const m = e?.message || String(e);
  if (MENSAGENS[m]) return MENSAGENS[m];
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão com a internet. Tente de novo.';
  return m;
};
const ok = ({ data, error }) => { if (error) throw new Error(traduzir(error)); return data; };

export async function rpc(nome, args) { return ok(await supabase.rpc(nome, args)); }

async function todos(montar) {
  const out = [];
  for (let de = 0; ; de += PAGINA) {
    const lote = ok(await montar().range(de, de + PAGINA - 1));
    out.push(...lote);
    if (lote.length < PAGINA) return out;
  }
}

export async function sessao() { return (await supabase.auth.getSession()).data.session; }

export async function meuVinculo(userId) {
  const m = ok(await supabase.from('membros').select('deposito_id, papel, nome, expediente_ativo').eq('user_id', userId).maybeSingle());
  return m ? { depositoId: m.deposito_id, papel: m.papel, nome: m.nome, expediente: m.expediente_ativo } : null;
}

const desde = (dias) => new Date(Date.now() - dias * 86400000).toISOString();
const SEL_PEDIDO = '*, itens:pedido_itens(produto_id, qtd, preco)';

export async function carregarDeposito(depId, papel) {
  const gestor = papel !== 'entregador';
  const [deposito, produtos, clientes, membros, recentes, pendentes, movimentos, acertos] = await Promise.all([
    supabase.from('depositos').select('*').eq('id', depId).single().then(ok),
    supabase.from('produtos').select('*').eq('deposito_id', depId).order('ordem').then(ok),
    todos(() => supabase.from('clientes').select('*').eq('deposito_id', depId).order('criado_em')),
    supabase.from('membros').select('user_id, papel, nome, expediente_ativo').eq('deposito_id', depId).order('criado_em').then(ok),
    todos(() => supabase.from('pedidos').select(SEL_PEDIDO).eq('deposito_id', depId).gte('criado_em', desde(120)).order('criado_em')),
    todos(() => supabase.from('pedidos').select(SEL_PEDIDO).eq('deposito_id', depId).lt('criado_em', desde(120))
      .or('status.in.(novo,rota),and(pagamento.eq.fiado,pago.eq.false),vale_status.eq.pendente')),
    gestor ? todos(() => supabase.from('movimentos').select('*').eq('deposito_id', depId).gte('criado_em', desde(120)).order('criado_em')) : [],
    supabase.from('acertos').select('*').eq('deposito_id', depId).gte('dia', desde(40).slice(0, 10)).then(ok),
  ]);
  const convite = papel === 'dono' ? (await supabase.from('convites').select('codigo').eq('deposito_id', depId).maybeSingle().then(ok))?.codigo : null;
  const vistos = new Set(recentes.map((p) => p.id));
  const pedidos = [...pendentes.filter((p) => !vistos.has(p.id)), ...recentes];
  return { deposito, produtos, clientes, membros, pedidos, movimentos, acertos, convite };
}

export async function localizacoesDoDia(depId) {
  const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
  return todos(() => supabase.from('localizacoes').select('entregador_id, lat, lng, precisao, criado_em')
    .eq('deposito_id', depId).gte('criado_em', inicio.toISOString()).order('criado_em'));
}

export async function enviarLocalizacao(depId, userId, pos) {
  ok(await supabase.from('localizacoes').insert({ deposito_id: depId, entregador_id: userId,
    lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: pos.coords.accuracy ?? null }));
}

export const atualizar = async (tabela, id, campos, chave = 'id') => ok(await supabase.from(tabela).update(campos).eq(chave, id).select());
export const inserir = async (tabela, linha) => ok(await supabase.from(tabela).insert(linha));

/** Escuta mudanças do depósito. onMudanca(tabela, payload) a cada evento; onStatus(status) quando o canal conecta ou cai. Devolve função para parar. */
export function assinar(depId, onMudanca, onStatus = () => {}) {
  const canal = supabase.channel('dep-' + depId);
  for (const t of ['pedidos', 'produtos', 'clientes', 'movimentos', 'acertos', 'membros', 'localizacoes', 'depositos']) {
    canal.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: (t === 'depositos' ? 'id' : 'deposito_id') + '=eq.' + depId },
      (payload) => onMudanca(t, payload));
  }
  canal.subscribe((status) => onStatus(status));
  return () => supabase.removeChannel(canal);
}
