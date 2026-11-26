# Observatório de Bolhas — protótipo completo

Sistema educativo para visualizar padrões **locais e voluntários** de consumo de conteúdo. Inclui backend Node.js/Express, MySQL, dashboard responsivo e extensão Chrome/Edge Manifest V3.

## Pré-requisitos

- Node.js 20 ou superior
- MySQL 8 ou superior
- Google Chrome ou Microsoft Edge

## Instalação no Windows com VS Code

1. Abra a pasta `backend` em um terminal do VS Code.
2. Entre na pasta `backend` e execute `npm install` no Prompt de Comando.
3. No VS Code, copie `.env.example` para `.env`. Preencha o usuário e a senha do MySQL e defina uma chave em `INGEST_TOKEN`, como uma sequência de 40 caracteres aleatórios. Guarde o `.env` para uso local.
4. Execute `npm run setup` no Prompt de Comando para criar o banco e as tabelas.
5. Execute `npm start` no Prompt de Comando.
6. Abra [http://localhost:3000](http://localhost:3000) e insira o token do `.env` para acessar o painel.
7. Abra `chrome://extensions` ou `edge://extensions`, habilite o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e selecione a pasta `extension`.
8. Clique no ícone da extensão, informe a mesma chave `INGEST_TOKEN`, marque **Permitir coleta voluntária** e salve. Recarregue as abas do YouTube, Google, Bing ou DuckDuckGo que deseja monitorar.

## Como usar

- Para registrar o tempo de vídeo, mantenha o YouTube em uma aba visível e em foco, com o vídeo em reprodução.
- O painel mostra categorias, evolução diária, cliques, pesquisas e alertas. Os filtros são **Hoje**, **7 dias**, **30 dias** e **90 dias**.
- Em **Vídeos assistidos**, digite ou selecione a categoria correta e clique em **Salvar**. A correção vale para todo o tempo registrado daquele vídeo e para novas visualizações. O painel recalcula os indicadores e o alerta.
- Use **Apagar todos os dados coletados** para excluir permanentemente os registros. Para interromper novas coletas, desmarque a opção de coleta na extensão.

## Atualizar uma instalação existente

1. Pare o servidor com `Ctrl+C`, salve as alterações feitas no VS Code e mantenha seu `backend/.env` atual.
2. Na pasta `backend`, execute `npm.cmd run setup` para criar a tabela `videos` e vincular a ela os novos eventos. Quando aparecer **Banco de dados configurado!**, execute `npm.cmd start`.
3. Em `chrome://extensions` ou `edge://extensions`, clique em **Recarregar** na extensão. Recarregue também o painel e as abas que deseja monitorar.

Os registros antigos continuam nas métricas. A lista de correção começa com os vídeos identificados pela versão atual da extensão, que registra o identificador do vídeo.

## Entropia e alerta

O painel usa a equação (11) de [Zhang et al. (2025)](https://doi.org/10.1007/s41019-025-00288-9), adaptada ao tempo assistido. Para cada categoria, `p` é a fração dos segundos de vídeo do período e `K` é o número de categorias com tempo de vídeo registrado. A entropia normalizada é `-soma(p * log2(p)) / log2(K)`. Uma única categoria recebe 0. O painel mostra um traço quando ainda não há tempo registrado.

O alerta aparece quando as três condições são atendidas no período selecionado:

- Pelo menos 120 minutos de vídeo assistidos.
- Pelo menos 90% do tempo em uma única categoria.
- Entropia normalizada de até 0,50.

Esses limites são escolhas do protótipo para sinalizar concentração no consumo observado. A entropia e os 120 minutos consideram apenas eventos de vídeo. A categoria `Outros` entra na distribuição e pode ser revista em **Vídeos assistidos**.

## Privacidade e limitações

- O projeto foi feito para uso local, pessoal e consentido.
- O tempo de vídeo é estimado a partir de intervalos em que a aba do YouTube está visível e em foco, com o vídeo em reprodução.
- O classificador usa palavras-chave em português e pode atribuir uma categoria incorreta ou classificar o vídeo como `Outros`.
- O título e o identificador de cada vídeo reconhecido ficam no MySQL local, junto com a categoria e o tempo registrado. Esses dados permitem corrigir a categoria por vídeo.
- Em pesquisas e cliques, o sistema registra a categoria inferida. O texto da pesquisa e o destino do clique ficam fora dos registros.
- O alerta descreve a concentração do conteúdo assistido. Para estudar a diversidade das recomendações exibidas pelo YouTube, seria necessário coletar esses dados separadamente.
- O painel guarda a chave na `sessionStorage` da aba. A extensão guarda a chave e as preferências no armazenamento local do perfil do navegador. As coletas enviadas ao mesmo servidor entram no mesmo histórico do MySQL.
- O filtro **Hoje** cobre as últimas 24 horas. Os filtros de **7**, **30** e **90 dias** também usam janelas móveis.

## API

- `GET /api/health` — verifica a conexão com o banco.
- `POST /api/eventos` — recebe `tipo`, `site`, `categoria` e `duracao_segundos`. O tipo pode ser `video`, `clique` ou `pesquisa`. Para vídeos, aceita também `video_id` e `titulo`.
- `GET /api/dashboard?dias=1|7|30|90` — retorna estatísticas, vídeos assistidos e alertas do período.
- `PUT /api/videos/:id/categoria` — recebe `{categoria}` e atualiza a categoria do vídeo.
- `GET /api/eventos` — retorna os últimos 100 eventos.
- `DELETE /api/eventos` — apaga os dados coletados.

Os endpoints de dados usam o cabeçalho `x-api-token`, com a chave definida em `INGEST_TOKEN` no `.env`.
