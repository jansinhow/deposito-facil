// Aba Mapa: posição atual e trajeto do dia de cada entregador, ao vivo.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { localizacoesDoDia } from '../lib/dados.js';
import { diaLocal } from '../lib/regras.js';
import { esc, minutosDesde, hora } from './comum.js';

const ITABORAI = [-22.744, -42.859];
const VELHO_MIN = 5;
let cache = { dep: null, dia: null, pontos: [] };
let mapa = null, camadas = {}, vista = null, relogio = null, ctxAtual = null, ajustado = false;

const cor = (i) => ['#bf4710', '#245f9e', '#1d7f55', '#93600e', '#7a3fa0', '#b83226'][i % 6];
const ha = (d) => { const m = minutosDesde(d); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : `às ${hora(d)}`; };

function ultimaDe(id) { for (let i = cache.pontos.length - 1; i >= 0; i--) if (cache.pontos[i].entregador_id === id) return cache.pontos[i]; return null; }

export function vMapa(ctx) {
  const ents = ctx.dados.membros.filter((m) => m.papel === 'entregador');
  return `<div class="head"><div><h1>Mapa dos entregadores</h1><p class="muted">Posição ao vivo de quem está com o expediente ligado e o trajeto feito hoje.</p></div></div>
  <div class="two">
    <div id="mapa" class="mapa" role="region" aria-label="Mapa dos entregadores"></div>
    <section class="panel"><div class="panel-h"><h3>Equipe agora</h3></div><div class="alerts" id="mapa-lista">${listaHtml(ctx, ents)}</div></section>
  </div>
  <p class="note">A localização só é enviada enquanto o app do entregador está aberto na tela e com o expediente ligado. Com o celular bloqueado ela para; isso será resolvido no app de celular.</p>`;
}

function listaHtml(ctx, ents) {
  if (!ents.length) return '<div class="empty">Nenhum entregador na equipe ainda.</div>';
  return ents.map((e, i) => {
    const u = ultimaDe(e.user_id), rota = ctx.dados.pedidos.filter((p) => p.status === 'rota' && p.entregador_id === e.user_id).length;
    const sinal = !e.expediente_ativo ? ['', 'Fora do expediente'] : !u ? ['warn', 'Expediente ligado, sem sinal ainda'] : minutosDesde(u.criado_em) > VELHO_MIN ? ['warn', `Sem sinal ${ha(u.criado_em)}`] : ['ok', `Localização ${ha(u.criado_em)}`];
    return `<div class="alert"><span class="dot ${sinal[0] || 'info'}" style="${sinal[0] ? '' : 'background:var(--muted)'}"></span><div><strong style="color:${cor(i)}">${esc(e.nome)}</strong><p>${sinal[1]}${rota ? ` · ${rota} entrega${rota > 1 ? 's' : ''} em rota` : ''}</p></div>
      ${u ? `<button class="btn sm" data-centralizar="${e.user_id}">Ver no mapa</button>` : ''}</div>`;
  }).join('');
}

function desenharCamadas() {
  if (!mapa || !ctxAtual) return;
  const ents = ctxAtual.dados.membros.filter((m) => m.papel === 'entregador');
  Object.values(camadas).forEach((c) => c.remove()); camadas = {};
  const limites = [];
  ents.forEach((e, i) => {
    const pts = cache.pontos.filter((p) => p.entregador_id === e.user_id).map((p) => [p.lat, p.lng]);
    if (!pts.length) return;
    const g = L.layerGroup();
    if (pts.length > 1) L.polyline(pts, { color: cor(i), weight: 4, opacity: 0.55 }).addTo(g);
    const u = ultimaDe(e.user_id), velho = !e.expediente_ativo || minutosDesde(u.criado_em) > VELHO_MIN;
    L.marker(pts[pts.length - 1], { title: e.nome, icon: L.divIcon({ className: '', iconSize: null,
      html: `<div class="pin ${velho ? 'velho' : ''}"><b style="${velho ? '' : `background:${cor(i)}`}">${esc(e.nome)} · ${ha(u.criado_em)}</b><i style="${velho ? '' : `background:${cor(i)}`}"></i></div>` }) }).addTo(g);
    g.addTo(mapa); camadas[e.user_id] = g; limites.push(...pts);
  });
  if (!ajustado && limites.length) { mapa.fitBounds(limites, { padding: [40, 40], maxZoom: 16 }); ajustado = true; }
  const lista = document.getElementById('mapa-lista'); if (lista) lista.innerHTML = listaHtml(ctxAtual, ents);
}

export async function montarMapa(ctx) {
  ctxAtual = ctx;
  const el = document.getElementById('mapa'); if (!el) return;
  if (mapa) { vista = { c: mapa.getCenter(), z: mapa.getZoom() }; mapa.remove(); }
  mapa = L.map(el, { zoomControl: true }).setView(vista ? vista.c : ITABORAI, vista ? vista.z : 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
  if (vista) ajustado = true;
  const dep = ctx.dados.deposito.id, dia = diaLocal(new Date());
  if (cache.dep !== dep || cache.dia !== dia) {
    try { cache = { dep, dia, pontos: await localizacoesDoDia(dep) }; } catch (e) { cache = { dep, dia, pontos: [] }; }
  }
  desenharCamadas();
  clearInterval(relogio);
  relogio = setInterval(() => { if (!document.getElementById('mapa')) return clearInterval(relogio); desenharCamadas(); }, 30000);
}

/** Chamado pelo tempo real quando chega uma posição nova. */
export function aoNovaPosicao(linha) {
  if (!linha || cache.dep !== linha.deposito_id) return;
  cache.pontos.push(linha);
  if (document.getElementById('mapa')) desenharCamadas();
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-centralizar]'); if (!b || !mapa) return;
  const u = ultimaDe(b.dataset.centralizar); if (u) mapa.setView([u.lat, u.lng], 16);
  document.getElementById('mapa')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
