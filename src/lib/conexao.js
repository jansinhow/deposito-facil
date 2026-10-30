// Mantém o canal de tempo real vivo: se cair, avisa e reconecta.
// conectar(onStatus) abre o canal e devolve uma função que o fecha.

const FALHAS = new Set(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']);

export function manterConectado(conectar, { onAviso = () => {}, onVoltou = () => {}, esperaMs = 5000 } = {}) {
  let fechar = null, timer = null, parado = false, caiu = false;

  function abrir() {
    if (parado) return;
    let atual = null;
    atual = conectar((status) => {
      if (parado || fechar !== atual) return;
      if (status === 'SUBSCRIBED') { if (caiu) { caiu = false; onVoltou(); } return; }
      if (FALHAS.has(status)) {
        caiu = true;
        onAviso('Sem atualização ao vivo. Tentando reconectar…');
        const f = fechar; fechar = null; f?.();
        clearTimeout(timer); timer = setTimeout(abrir, esperaMs);
      }
    });
    fechar = atual;
  }

  abrir();
  return () => { parado = true; clearTimeout(timer); const f = fechar; fechar = null; f?.(); };
}
