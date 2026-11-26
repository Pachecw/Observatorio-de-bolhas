let token=sessionStorage.getItem('observatorio_token')||'',days=7,charts=[];
let lastLoad = 0;
const el=id=>document.getElementById(id);
el('token').value=token;
async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'x-api-token': token, ...options.headers }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.erro || 'Não foi possível consultar o servidor');
  return data;
}
function draw(id,type,labels,data){let c=el(id);let i=charts.findIndex(x=>x.canvas===c);if(i>=0){charts[i].destroy();charts.splice(i,1)}if(!window.Chart)return;charts.push(new Chart(c,{type,data:{labels,datasets:[{label:type==='line'?'Eventos':'Atenção',data,borderColor:'#299f94',backgroundColor:['#1a7c88','#3fa99c','#73c9ba','#9faddd','#e0b477','#b5c3d6','#e29c92'],borderWidth:3,borderRadius:7,tension:.35,fill:false}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:type==='line'?{y:{beginAtZero:true,ticks:{precision:0}}}: {y:{beginAtZero:true}}}}))}
function mostrarVideos(videos) {
  const lista = el('video-list');
  lista.replaceChildren();

  if (videos.length === 0) {
    const vazio = document.createElement('p');
    vazio.className = 'muted';
    vazio.textContent = 'Os vídeos aparecem aqui após uma nova coleta no período selecionado.';
    lista.append(vazio);
    return;
  }

  for (const video of videos) {
    const linha = el('video-row').content.firstElementChild.cloneNode(true);
    const segundos = Number(video.segundos_video);

    linha.querySelector('strong').textContent = video.titulo;
    linha.querySelector('small').textContent =
      `${Math.floor(segundos / 60)} min ${segundos % 60} s assistidos`;

    const form = linha.querySelector('form');
    const campo = form.elements.categoria;
    const botao = form.querySelector('button');

    campo.value = video.categoria;
    campo.setAttribute('aria-label', `Categoria de ${video.titulo}`);

    form.onsubmit = async evento => {
      evento.preventDefault();
      const categoria = campo.value.trim();
      const status = el('video-status');

      if (!categoria) {
        status.textContent = 'Informe uma categoria para o vídeo.';
        campo.focus();
        return;
      }

      botao.disabled = true;
      status.textContent = 'Salvando categoria…';

      try {
        await api(`/api/videos/${video.video_id}/categoria`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ categoria })
        });
        status.textContent = 'Categoria atualizada.';
        await load();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        botao.disabled = false;
      }
    };

    lista.append(linha);
  }
}

async function load() {
  const request = ++lastLoad;

  try {
    const data = await api('/api/dashboard?dias=' + days);
    if (request !== lastLoad) return;

    el('auth').hidden = true;
    el('auth-status').textContent = '';
    el('content').hidden = false;

    const totals = data.totais;
    const seconds = Number(totals.segundos_video);
    el('watch').textContent =
      Math.floor(seconds / 3600) + 'h ' + Math.floor((seconds % 3600) / 60) + 'min';
    el('clicks').textContent = totals.cliques;
    el('searches').textContent = totals.pesquisas;
    el('concentration').textContent = data.indicadores.concentracao_pct + '%';
    el('criterion').textContent = 'Base: ' + data.indicadores.criterio;

    const entropy = data.indicadores.entropia;
    el('entropy').textContent = entropy == null ? '—' : entropy.toLocaleString('pt-BR', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3
    });

    const categories = data.categorias.slice(0, 8);
    draw('categoriesChart', 'bar', categories.map(item => item.categoria), categories.map(item => {
      return seconds > 0 ? Number(item.segundos_video) / 60 : Number(item.eventos);
    }));
    draw('timeChart', 'line', data.serie.map(item => item.data.slice(5)),
      data.serie.map(item => Number(item.eventos)));

    el('alerts').replaceChildren(...data.alertas.map(alerta => {
      const div = document.createElement('div');
      div.className = 'alert ' + alerta.nivel;
      div.textContent = alerta.texto;
      return div;
    }));

    el('sites').replaceChildren(...data.sites.map(site => {
      const row = document.createElement('div');
      row.className = 'site';
      const name = document.createElement('span');
      const count = document.createElement('span');
      name.textContent = site.site;
      count.textContent = site.eventos + ' eventos';
      row.append(name, count);
      return row;
    }));

    mostrarVideos(data.videos);
  } catch (error) {
    if (request !== lastLoad) return;
    el('auth').hidden = false;
    el('content').hidden = true;
    el('auth-status').textContent = error.message;
  }
}

el('connect').onclick = () => {
  token = el('token').value.trim();
  sessionStorage.setItem('observatorio_token', token);
  load();
};

const filtros = document.querySelectorAll('[data-days]');
for (const botao of filtros) {
  botao.onclick = () => {
    days = Number(botao.dataset.days);
    for (const filtro of filtros) filtro.classList.toggle('selected', filtro === botao);
    el('video-status').textContent = '';
    if (token) load();
  };
}

el('clear').onclick = async () => {
  if (!confirm('Apagar permanentemente TODOS os eventos coletados?')) return;

  try {
    await api('/api/eventos', { method: 'DELETE' });
    el('status').textContent = 'Dados apagados.';
    el('video-status').textContent = '';
    await load();
  } catch (error) {
    el('status').textContent = error.message;
  }
};

window.addEventListener('focus', () => {
  if (token && !el('content').hidden && !el('video-list').contains(document.activeElement)) {
    load();
  }
});

if (token) load();