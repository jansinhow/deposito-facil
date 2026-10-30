import { describe, it, expect, vi } from 'vitest';
import { criarRastreador } from './rastreio.js';

const pos = (lat) => ({ coords: { latitude: lat, longitude: -42.8, accuracy: 12 } });

function geoFalso() {
  const g = { cb: null, erro: null, limpo: false,
    watchPosition(cb, erro) { g.cb = cb; g.erro = erro; return 7; },
    clearWatch(id) { if (id === 7) g.limpo = true; } };
  return g;
}

describe('criarRastreador', () => {
  it('envia no máximo uma posição a cada 20 s', () => {
    let t = 0;
    const enviar = vi.fn(), geo = geoFalso();
    const r = criarRastreador({ enviar, agora: () => t, geo });
    r.iniciar();
    t = 0; geo.cb(pos(1));
    t = 5000; geo.cb(pos(2));
    t = 21000; geo.cb(pos(3));
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviar.mock.calls[1][0].coords.latitude).toBe(3);
  });

  it('depois de parar, não envia mais e solta o GPS', () => {
    let t = 0;
    const enviar = vi.fn(), geo = geoFalso();
    const r = criarRastreador({ enviar, agora: () => t, geo });
    r.iniciar(); r.parar();
    t = 60000; r.aoPosicao(pos(1));
    expect(enviar).not.toHaveBeenCalled();
    expect(geo.limpo).toBe(true);
  });

  it('permissão negada avisa "Localização desligada"', () => {
    const onErro = vi.fn(), geo = geoFalso();
    criarRastreador({ enviar: vi.fn(), geo, onErro }).iniciar();
    geo.erro({ code: 1, message: 'User denied' });
    expect(onErro).toHaveBeenCalledWith('Localização desligada. Permita o acesso à localização para o dono ver você no mapa.');
  });

  it('sem GPS no aparelho avisa sem quebrar', () => {
    const onErro = vi.fn();
    const r = criarRastreador({ enviar: vi.fn(), geo: null, onErro });
    expect(r.iniciar()).toBe(false);
    expect(onErro).toHaveBeenCalledWith('Este aparelho não tem localização disponível.');
  });

  it('falha ao enviar não derruba o rastreio e tenta de novo na próxima posição', async () => {
    let t = 0;
    const enviar = vi.fn().mockRejectedValueOnce(new Error('rede')).mockResolvedValue(undefined);
    const onErro = vi.fn(), geo = geoFalso();
    criarRastreador({ enviar, agora: () => t, geo, onErro }).iniciar();
    geo.cb(pos(1)); await Promise.resolve(); await Promise.resolve();
    t = 3000; geo.cb(pos(2));
    expect(enviar).toHaveBeenCalledTimes(2);
  });
});
