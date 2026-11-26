const DIAS_DO_AVISO = 7;

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  const sitePermitido = /^https:\/\/(www\.youtube\.com|www\.google\.com|www\.google\.com\.br|www\.bing\.com|duckduckgo\.com)\//;

  if (message?.kind !== 'EVENT' || !sitePermitido.test(sender.url || '')) {
    return;
  }

  const dados = message.payload;

  if (!dados || !['video', 'clique', 'pesquisa'].includes(dados.tipo)) {
    return;
  }

  chrome.storage.local.get(
    ['enabled', 'token', 'endpoint'],
    async function (config) {
      if (!config.enabled || !config.token) {
        sendResponse({ ok: false });
        return;
      }

      const servidor = (
        config.endpoint || 'http://localhost:3000'
      ).replace(/\/$/, '');

      const headers = {
        'Content-Type': 'application/json',
        'x-api-token': config.token
      };

      try {
        const envio = await fetch(servidor + '/api/eventos', {
          method: 'POST',
          headers,
          body: JSON.stringify(dados)
        });

        if (!envio.ok) {
          throw new Error(
            'Erro ao registrar evento. HTTP ' + envio.status
          );
        }

        if (dados.tipo !== 'video') {
          sendResponse({ ok: true });
          return;
        }

        const consulta = await fetch(
          servidor + '/api/dashboard?dias=' + DIAS_DO_AVISO,
          { headers }
        );

        if (!consulta.ok) {
          throw new Error(
            'Erro ao consultar alerta. HTTP ' + consulta.status
          );
        }

        const painel = await consulta.json();

        const alerta = painel.alertas.find(function (item) {
          return item.nivel === 'atencao';
        });

        sendResponse({
          ok: true,
          alerta: alerta ? alerta.texto : null,
          dias: DIAS_DO_AVISO
        });
      } catch (erro) {
        console.error('Observatório:', erro.message);
        sendResponse({ ok: false, erro: erro.message });
      }
    }
  );

  
  return true;
});