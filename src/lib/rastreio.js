// Rastreio do entregador: acompanha o GPS e envia no máximo uma posição a cada intervaloMs.

export function criarRastreador({ enviar, agora = () => Date.now(), intervaloMs = 20000, onErro = () => {}, onEnvio = () => {},
  geo = typeof navigator !== 'undefined' ? navigator.geolocation : null } = {}) {
  let id = null, ultimo = -Infinity, ativo = false;

  function aoPosicao(pos) {
    if (!ativo) return;
    const t = agora();
    if (t - ultimo < intervaloMs) return;
    ultimo = t;
    let envio;
    try { envio = Promise.resolve(enviar(pos)); } catch (e) { envio = Promise.reject(e); }
    envio.then(() => onEnvio(pos, t), () => { ultimo = -Infinity; onErro('Sem conexão para enviar a localização. Tentando de novo.'); });
  }

  function aoErro(e) {
    if (e && e.code === 1) onErro('Localização desligada. Permita o acesso à localização para o dono ver você no mapa.');
    else onErro('Sem sinal de GPS no momento. Tentando de novo.');
  }

  return {
    iniciar() {
      if (!geo) { onErro('Este aparelho não tem localização disponível.'); return false; }
      ativo = true; ultimo = -Infinity;
      id = geo.watchPosition(aoPosicao, aoErro, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
      return true;
    },
    parar() {
      ativo = false;
      if (id !== null && geo) geo.clearWatch(id);
      id = null;
    },
    aoPosicao,
    get ativo() { return ativo; },
  };
}
