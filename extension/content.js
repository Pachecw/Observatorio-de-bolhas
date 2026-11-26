(()=>{'use strict';
let avisoExibido = false;

function mostrarAviso(texto, dias) {
  if (avisoExibido || document.hidden || !document.hasFocus()) {
    return;
  }

  avisoExibido = true;

  const aviso = document.createElement('div');
  aviso.id = 'observatorio-aviso-bolha';
  aviso.setAttribute('role', 'alert');

  aviso.style.cssText = `
    position: fixed;
    right: 16px;
    bottom: 16px;
    width: 360px;
    max-width: calc(100vw - 32px);
    box-sizing: border-box;
    padding: 20px;
    background: white;
    color: #17213a;
    border: 2px solid #c58a16;
    border-radius: 12px;
    box-shadow: 0 4px 20px #0004;
    z-index: 2147483647;
    font: 14px/1.5 system-ui;
  `;

  const titulo = document.createElement('strong');
  titulo.textContent = 'Observatório de Bolhas';

  const mensagem = document.createElement('p');
  mensagem.textContent = texto;

  const periodo = document.createElement('p');
  periodo.textContent =
    'Período analisado: últimos ' + dias + ' dias.';

  const fechar = document.createElement('button');
  fechar.type = 'button';
  fechar.textContent = 'Entendi';

  fechar.style.cssText = `
    padding: 8px 16px;
    background: #172e52;
    color: white;
    border: 0;
    border-radius: 6px;
    cursor: pointer;
  `;

  fechar.onclick = function () {
    aviso.remove();
  };

  aviso.append(titulo, mensagem, periodo, fechar);

  const local = document.fullscreenElement || document.body;
  local.append(aviso);
}
const SITE=location.hostname.replace(/^www\./,'');let lastSearch='', lastTick=Date.now();
const categories=[['Política',/pol[ií]tic|elei[cç]|governo|presidente|congresso|senado|partido|democracia/i],['Tecnologia',/tecnolog|programa[cç]|javascript|python|software|intelig[eê]ncia artificial|computador|celular|ia generativa/i],['Saúde',/sa[uú]de|medicin|hospital|doen[cç]|nutri[cç]|exerc[ií]cio|fitness/i],['Educação',/escola|educa[cç]|universidade|vestibular|enem|professor|aula|estud/i],['Ciência',/ci[eê]ncia|pesquisa cient[ií]fica|f[ií]sica|qu[ií]mica|biologia|astronomia/i],['Economia',/economia|finan[cç]|investimento|dinheiro|bolsa de valores|juros|infla[cç]/i],['Entretenimento',/m[uú]sica|filme|s[eé]rie|celebridade|humor|novela|show/i],['Esportes',/futebol|jogo|esporte|basquete|v[oô]lei|corrida|atleta/i],['Games',/videogame|minecraft|roblox|gamer|gameplay|jogos eletr[oô]nicos/i]];
function category(text){return categories.find(([,re])=>re.test(text||''))?.[0]||'Outros'}
function report(payload){try{chrome.runtime.sendMessage({kind:'EVENT',payload:{...payload,site:SITE}},
  function (resposta) {
  if (chrome.runtime.lastError) {
    console.warn(
      'Observatório:',
      chrome.runtime.lastError.message
    );
    return;
  }

  if (resposta?.erro) {
    console.warn('Observatório:', resposta.erro);
  }

  if (resposta?.alerta) {
    mostrarAviso(resposta.alerta, resposta.dias);
  }
})}catch(e){/* extensão recarregada */}}
function searchEvent(){const params=new URLSearchParams(location.search);const q=params.get('q')|| (SITE==='duckduckgo.com'?params.get('q'):null);if(!q||q===lastSearch)return;lastSearch=q;report({tipo:'pesquisa',categoria:category(q),duracao_segundos:0})}
if(SITE.includes('google.')||SITE==='bing.com'||SITE==='duckduckgo.com'){searchEvent();}
let clickT=0;document.addEventListener('click',e=>{let target=e.target.closest('a,button');
  if (target?.closest('#observatorio-aviso-bolha')) return;
  if(!target||Date.now()-clickT<750)return;clickT=Date.now();if(target.closest('form')&&target.type==='submit')return;let text=(target.getAttribute('aria-label')||target.innerText||'').slice(0,140);report({tipo:'clique',categoria:category(text||document.title),duracao_segundos:0});},true);
function identificarVideo() {
  const partes = location.pathname.split('/');
  let id = null;

  if (partes[1] === 'watch') {
    id = new URLSearchParams(location.search).get('v');
  } else if (['shorts', 'live', 'embed'].includes(partes[1])) {
    id = partes[2];
  }

  return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : null;
}

function videoTick() {
  const agora = Date.now();
  const segundos = Math.min(15, Math.round((agora - lastTick) / 1000));
  lastTick = agora;

  if (SITE !== 'youtube.com' || document.hidden || !document.hasFocus()) return;

  const video = document.querySelector('video');
  if (!video || video.paused || video.ended || video.readyState < 2 || segundos <= 0) return;

  const titulo = (
    document.querySelector('h1.ytd-watch-metadata')?.textContent ||
    document.title ||
    ''
  ).trim();
  const id = identificarVideo();

  report({
    tipo: 'video',
    categoria: category(titulo),
    duracao_segundos: segundos,
    video_id: id,
    titulo: id ? titulo : null
  });
}
setInterval(videoTick,10000);document.addEventListener('visibilitychange',()=>{lastTick=Date.now()});window.addEventListener('focus',()=>{lastTick=Date.now()});
})();