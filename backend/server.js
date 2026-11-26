require('dotenv').config();
const express=require('express'),mysql=require('mysql2/promise'),helmet=require('helmet'),rateLimit=require('express-rate-limit'),path=require('path'),crypto=require('crypto');
const app=express();app.disable('x-powered-by');app.use(helmet({contentSecurityPolicy:false}));app.use(express.json({limit:'20kb'}));
const pool=mysql.createPool({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||'',database:process.env.DB_NAME||'observatorio_bolhas',waitForConnections:true,connectionLimit:8,dateStrings:true});
const TOKEN=process.env.INGEST_TOKEN;
if(!TOKEN || TOKEN==='troque-por-uma-chave-grande-e-aleatoria'){console.error('Configure INGEST_TOKEN seguro no .env');process.exit(1)}
function authorized(req,res,next){let value=req.get('x-api-token')||'';if(Buffer.byteLength(value)!==Buffer.byteLength(TOKEN)||!crypto.timingSafeEqual(Buffer.from(value),Buffer.from(TOKEN)))return res.status(401).json({erro:'Token inválido'});next()}
app.use('/api',rateLimit({windowMs:60*1000,limit:240,standardHeaders:'draft-7',legacyHeaders:false}));
app.use(express.static(path.join(__dirname,'../frontend')));
const allowedTypes=['video','clique','pesquisa'];
function field(s,max){return typeof s==='string'?s.trim().slice(0,max):''}
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const MINIMO_SEGUNDOS = 120 * 60;
const MINIMO_CONCENTRACAO = 0.90;
const LIMITE_ENTROPIA = 0.50;

function erroInterno(res, error) {
  console.error(error);
  res.status(500).json({ erro: 'Erro interno' });
}

async function emTransacao(operacao) {
  const db = await pool.getConnection();

  try {
    await db.beginTransaction();
    await operacao(db);
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

function calcularEntropia(categorias, totalSegundos) {
  if (totalSegundos === 0) return null;

  let entropia = 0;
  let categoriasComVideo = 0;

  for (const item of categorias) {
    const segundos = Number(item.segundos_video);
    if (segundos === 0) continue;

    const proporcao = segundos / totalSegundos;
    entropia -= proporcao * Math.log2(proporcao);
    categoriasComVideo++;
  }

  // Equação (11) de Zhang et al. (2025), adaptada ao tempo assistido.
  if (categoriasComVideo === 1) return 0;
  return Math.min(1, entropia / Math.log2(categoriasComVideo));
}

app.post('/api/eventos', authorized, async (req, res) => {
  try {
    const { tipo, duracao_segundos, video_id } = req.body || {};
    if (!allowedTypes.includes(tipo)) {
      return res.status(400).json({ erro: 'Tipo inválido' });
    }

    const site = field(req.body.site, 80);
    const categoria = field(req.body.categoria, 80) || 'Outros';
    const titulo = field(req.body.titulo, 255) || null;
    const duracao = Number(duracao_segundos || 0);

    if (!site || !Number.isInteger(duracao) || duracao < 0 || duracao > 3600) {
      return res.status(400).json({ erro: 'Dados inválidos' });
    }
    if (video_id != null && (tipo !== 'video' || typeof video_id !== 'string' || !VIDEO_ID.test(video_id))) {
      return res.status(400).json({ erro: 'Identificador de vídeo inválido' });
    }

    const sql = `
      INSERT INTO eventos (tipo, site, categoria, titulo, video_id, duracao_segundos)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    const dados = [tipo, site, categoria, titulo, video_id || null, duracao];

    if (video_id) {
      await emTransacao(async db => {
        const nome = titulo || 'Vídeo sem título';

        // Ao receber outro intervalo do mesmo vídeo, atualiza só o título.
        await db.execute(`
          INSERT INTO videos (video_id, titulo, categoria) VALUES (?, ?, ?)
          ON DUPLICATE KEY UPDATE titulo = COALESCE(?, titulo)
        `, [video_id, nome, categoria, titulo]);

        await db.execute(sql, dados);
      });
    } else {
      await pool.execute(sql, dados);
    }

    res.status(201).json({ ok: true });
  } catch (error) {
    erroInterno(res, error);
  }
});

app.put('/api/videos/:id/categoria', authorized, async (req, res) => {
  try {
    const id = req.params.id;
    const categoria = field(req.body?.categoria, 80);

    if (!VIDEO_ID.test(id) || !categoria) {
      return res.status(400).json({ erro: 'Informe uma categoria válida para o vídeo' });
    }

    const [resultado] = await pool.execute(
      'UPDATE videos SET categoria = ? WHERE video_id = ?',
      [categoria, id]
    );
    if (resultado.affectedRows === 0) {
      return res.status(404).json({ erro: 'Vídeo não encontrado' });
    }

    res.json({ ok: true });
  } catch (error) {
    erroInterno(res, error);
  }
});

app.get('/api/dashboard', authorized, async (req, res) => {
  try {
    const dias = Number(req.query.dias || 7);
    if (![1, 7, 30, 90].includes(dias)) {
      return res.status(400).json({ erro: 'Período inválido' });
    }

    const periodo = 'e.criado_em >= DATE_SUB(NOW(), INTERVAL ? DAY)';
    const [categorias] = await pool.execute(`
      SELECT COALESCE(v.categoria, e.categoria) AS categoria,
        COUNT(*) AS eventos,
        SUM(e.tipo = 'clique') AS cliques,
        SUM(e.tipo = 'pesquisa') AS pesquisas,
        SUM(IF(e.tipo = 'video', e.duracao_segundos, 0)) AS segundos_video
      FROM eventos e LEFT JOIN videos v ON e.video_id = v.video_id
      WHERE ${periodo}
      GROUP BY COALESCE(v.categoria, e.categoria)
      ORDER BY segundos_video DESC, eventos DESC, categoria
    `, [dias]);

    const [sites] = await pool.execute(`
      SELECT e.site, COUNT(*) AS eventos, SUM(e.duracao_segundos) AS segundos_video
      FROM eventos e WHERE ${periodo}
      GROUP BY e.site ORDER BY eventos DESC LIMIT 10
    `, [dias]);

    const [serie] = await pool.execute(`
      SELECT DATE_FORMAT(e.criado_em, '%Y-%m-%d') AS data,
        COUNT(*) AS eventos, SUM(e.duracao_segundos) AS segundos_video
      FROM eventos e WHERE ${periodo}
      GROUP BY data ORDER BY data
    `, [dias]);

    const [pesquisas] = await pool.execute(`
      SELECT e.categoria, COUNT(*) AS quantidade
      FROM eventos e WHERE ${periodo} AND e.tipo = 'pesquisa'
      GROUP BY e.categoria ORDER BY quantidade DESC LIMIT 10
    `, [dias]);

    const [videos] = await pool.execute(`
      SELECT v.video_id, v.titulo, v.categoria,
        SUM(e.duracao_segundos) AS segundos_video
      FROM eventos e JOIN videos v ON e.video_id = v.video_id
      WHERE ${periodo} AND e.tipo = 'video'
      GROUP BY v.video_id, v.titulo, v.categoria
      HAVING SUM(e.duracao_segundos) > 0
      ORDER BY MAX(e.criado_em) DESC, v.video_id
    `, [dias]);

    const totais = { eventos: 0, cliques: 0, pesquisas: 0, segundos_video: 0 };
    for (const item of categorias) {
      totais.eventos += Number(item.eventos);
      totais.cliques += Number(item.cliques);
      totais.pesquisas += Number(item.pesquisas);
      totais.segundos_video += Number(item.segundos_video);
    }

    const segundos = totais.segundos_video;
    const soma = segundos || totais.eventos;
    const proporcoes = categorias.map(item => {
      const peso = segundos ? Number(item.segundos_video) : Number(item.eventos);
      return peso / soma;
    });
    const dominante = proporcoes.length ? Math.max(...proporcoes) : 0;
    const categoriaDominante = categorias[proporcoes.indexOf(dominante)]?.categoria || null;
    const hhi = proporcoes.reduce((total, p) => total + p * p, 0);
    const entropia = calcularEntropia(categorias, segundos);

    let alerta;

    if (segundos < MINIMO_SEGUNDOS) {
      const minutosFaltantes = Math.ceil((MINIMO_SEGUNDOS - segundos) / 60);
      alerta = {
        nivel: 'info',
        texto: `Tempo restante para avaliar a concentração no período: ${minutosFaltantes} min de vídeo.`
      };
    } else if (dominante >= MINIMO_CONCENTRACAO && entropia <= LIMITE_ENTROPIA) {
      const porcentagem = (dominante * 100).toLocaleString('pt-BR', {
        maximumFractionDigits: 1
      });
      alerta = {
        nivel: 'atencao',
        texto: `Possível bolha de consumo. ${categoriaDominante} concentra ${porcentagem}% do tempo assistido no período. Explore outros temas e perspectivas.`
      };
    } else {
      alerta = {
        nivel: 'positivo',
        texto: 'A concentração de consumo ficou abaixo do critério de alerta neste período.'
      };
    }

    res.json({
      dias, totais, categorias, sites, serie, pesquisas, videos,
      indicadores: {
        categoria_dominante: categoriaDominante,
        concentracao_pct: Math.round(dominante * 100),
        hhi: Math.round(hhi * 100) / 100,
        criterio: segundos ? 'tempo de vídeo' : 'contagem de eventos',
        entropia
      },
      alertas: [alerta]
    });
  } catch (error) {
    erroInterno(res, error);
  }
});

app.get('/api/eventos', authorized, async (req, res) => {
  try {
    const [eventos] = await pool.query(`
      SELECT e.id, e.tipo, e.site, COALESCE(v.categoria, e.categoria) AS categoria,
        COALESCE(v.titulo, e.titulo) AS titulo, e.video_id,
        e.duracao_segundos, e.criado_em
      FROM eventos e LEFT JOIN videos v ON e.video_id = v.video_id
      ORDER BY e.criado_em DESC LIMIT 100
    `);
    res.json(eventos);
  } catch (error) {
    erroInterno(res, error);
  }
});

app.delete('/api/eventos', authorized, async (req, res) => {
  try {
    await emTransacao(async db => {
      await db.query('DELETE FROM videos');
      await db.query('DELETE FROM eventos');
    });
    res.json({ ok: true });
  } catch (error) {
    erroInterno(res, error);
  }
});
app.get('/api/dashboard',authorized,async(req,res)=>{try{
 const dias=Number(req.query.dias||7);if(![1,7,30,90].includes(dias))return res.status(400).json({erro:'Período inválido'});
 const where='criado_em >= DATE_SUB(NOW(), INTERVAL ? DAY)';
 const [[totais]]=await pool.execute(`SELECT COUNT(*) AS eventos, COALESCE(SUM(tipo='clique'),0) AS cliques, COALESCE(SUM(tipo='pesquisa'),0) AS pesquisas,COALESCE(SUM(IF(tipo='video',duracao_segundos,0)),0) AS segundos_video FROM eventos WHERE ${where}`,[dias]);
 const [categorias]=await pool.execute(`SELECT categoria, COUNT(*) AS eventos,COALESCE(SUM(IF(tipo='video',duracao_segundos,0)),0) AS segundos_video FROM eventos WHERE ${where} GROUP BY categoria ORDER BY segundos_video DESC,eventos DESC`,[dias]);
 const [sites]=await pool.execute(`SELECT site,COUNT(*) AS eventos,COALESCE(SUM(duracao_segundos),0) AS segundos_video FROM eventos WHERE ${where} GROUP BY site ORDER BY eventos DESC LIMIT 10`,[dias]);
 const [serie]=await pool.execute(`SELECT DATE_FORMAT(criado_em,'%Y-%m-%d') AS data,COUNT(*) AS eventos,COALESCE(SUM(duracao_segundos),0) AS segundos_video FROM eventos WHERE ${where} GROUP BY data ORDER BY data`,[dias]);
 const [pesquisas]=await pool.execute(`SELECT categoria,COUNT(*) AS quantidade FROM eventos WHERE ${where} AND tipo='pesquisa' GROUP BY categoria ORDER BY quantidade DESC LIMIT 10`,[dias]);
 const weights=categorias.map(c=>Number(c.segundos_video)>0?Number(c.segundos_video):0);const totalVideo=weights.reduce((a,b)=>a+b,0);
 // Com tempo de vídeo, usamos a proporção de atenção por categoria; sem vídeos, a proporção de eventos.
 const vals=totalVideo?weights:categorias.map(c=>Number(c.eventos));const sum=vals.reduce((a,b)=>a+b,0);const shares=vals.map(n=>sum?n/sum:0);
 const maxShare=shares.length?Math.max(...shares):0;
 const hhi=shares.reduce((a,p)=>a+p*p,0);
 const alertas=[];if(Number(totais.eventos)<10)alertas.push({nivel:'info',texto:'Poucos dados coletados: os indicadores ainda são preliminares.'});
 if(Number(totais.eventos)>=10&&maxShare>=.7)alertas.push({nivel:'atencao',texto:`Uma categoria concentra ${(maxShare*100).toFixed(0)}% da atenção observada. Experimente fontes e perspectivas diferentes.`});
 if(Number(totais.eventos)>=10&&hhi>=.5)alertas.push({nivel:'atencao',texto:'Alta concentração temática no período. Isso pode indicar pouca diversidade de consumo, mas não comprova uma bolha algorítmica.'});
 if(!alertas.length)alertas.push({nivel:'positivo',texto:'Não detectamos concentração temática muito elevada neste período. Continue diversificando fontes.'});
 res.json({dias,totais,categorias,sites,serie,pesquisas,indicadores:{categoria_dominante:categorias[shares.indexOf(maxShare)]?.categoria||null,concentracao_pct:Math.round(maxShare*100),hhi:Math.round(hhi*100)/100,criterio:totalVideo?'tempo de vídeo':'contagem de eventos'},alertas});
 }catch(e){console.error(e);res.status(500).json({erro:'Erro interno'})}});
app.get('/api/eventos',authorized,async(req,res)=>{try{const [rows]=await pool.execute('SELECT id,tipo,site,categoria,titulo,duracao_segundos,criado_em FROM eventos ORDER BY criado_em DESC LIMIT 100');res.json(rows)}catch(e){console.error(e);res.status(500).json({erro:'Erro interno'})}});
app.delete('/api/eventos',authorized,async(req,res)=>{try{await pool.query('DELETE FROM eventos');res.json({ok:true})}catch(e){console.error(e);res.status(500).json({erro:'Erro interno'})}});
app.get('/api/health',async(req,res)=>{try{await pool.query('SELECT 1');res.json({ok:true})}catch(e){res.status(503).json({ok:false})}});
app.listen(Number(process.env.PORT||3000),()=>console.log('Dashboard: http://localhost:'+(process.env.PORT||3000)));
