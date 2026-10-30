import { describe, it, expect, vi } from 'vitest';
import { manterConectado } from './conexao.js';

function canalFalso() {
  const c = { abertos: 0, fechados: 0, status: null,
    conectar(onStatus) { c.abertos++; c.status = onStatus; return () => { c.fechados++; }; } };
  return c;
}

describe('manterConectado', () => {
  it('avisa e reconecta quando o canal falha', () => {
    vi.useFakeTimers();
    const c = canalFalso(), onAviso = vi.fn(), onVoltou = vi.fn();
    manterConectado(c.conectar, { onAviso, onVoltou, esperaMs: 5000 });
    c.status('SUBSCRIBED');
    c.status('CHANNEL_ERROR');
    expect(onAviso).toHaveBeenCalledWith('Sem atualização ao vivo. Tentando reconectar…');
    expect(c.fechados).toBe(1);
    vi.advanceTimersByTime(5000);
    expect(c.abertos).toBe(2);
    c.status('SUBSCRIBED');
    expect(onVoltou).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('primeira conexão bem-sucedida não conta como "voltou"', () => {
    const c = canalFalso(), onVoltou = vi.fn();
    manterConectado(c.conectar, { onVoltou });
    c.status('SUBSCRIBED');
    expect(onVoltou).not.toHaveBeenCalled();
  });

  it('parar() fecha o canal e cancela reconexões pendentes', () => {
    vi.useFakeTimers();
    const c = canalFalso();
    const parar = manterConectado(c.conectar, { esperaMs: 1000 });
    c.status('TIMED_OUT');
    parar();
    vi.advanceTimersByTime(5000);
    expect(c.abertos).toBe(1);
    vi.useRealTimers();
  });
});
