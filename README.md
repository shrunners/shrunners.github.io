# SH Runners — Painel do clube

Painel público e automático com a evolução de quem **aceitar participar**. Cada pessoa abre o link de participação, conecta o próprio Strava e passa a aparecer. A partir daí os dados se atualizam sozinhos a cada 6 horas.

```
docs/      → site no GitHub Pages
  index.html      Painel: destaques, ranking, marcas (5k/10k/21k/42k) e evolução
  atleta.html     Análise individual: km por semana com tendência, projeção até 31/12,
                  evolução do pace, pace por distância, início × agora e mês a mês
  semanas.html    Km por semana e por participante (igual à planilha), com CSV
  registros.html  Lista de todas as corridas, com filtro por atleta e distância
  conectar.html   Página para entrar ou sair do painel
worker/    → Cloudflare Worker: login com Strava, sincronização e API
```

Todas as páginas têm o filtro de **Período**: YTD do ano atual (até hoje), o acumulado de cada ano desde 2026 e, a partir de 2027, "Tudo". O ano novo aparece sozinho em janeiro.

**Por que tem um Worker?** O GitHub Pages só serve arquivos estáticos e não pode guardar a chave secreta do app Strava nem os tokens de cada atleta. O Worker da Cloudflare faz essa parte. O plano gratuito sobra para um clube.

## Modo atual: dados extraídos (sem Worker)

O site já vem com `docs/data.json`, que tem as corridas de 2026 do clube todo, extraídas das páginas do Strava em 17/12/2026, e o `docs/config.js` já aponta para ele. Para publicar, basta o passo 2 abaixo (GitHub Pages). O Worker não é necessário neste modo.

Para atualizar, peça ao Claude uma nova extração com o Chrome aberto e logado no Strava, troque o `docs/data.json` pelo novo arquivo e faça commit. O site atualiza em um ou dois minutos.

Neste modo, as marcas de 5k/10k/21k/42k ainda não aparecem. O painel mostra no lugar quantas corridas de 21 km ou mais e de 42 km ou mais cada um fez.

## O que aparece e o que não aparece

- Aparecem: primeiro nome com a inicial do sobrenome e, de cada corrida, a data (sem horário), a distância, o tempo em movimento e as melhores marcas de 5 km, 10 km, meia e maratona dentro dela.
- Não aparecem: rotas, mapas, horários, nomes dos treinos, frequência cardíaca e atividades privadas. O Worker guarda só esses números.
- Só contam corridas (Run, TrailRun e VirtualRun). Atividades mais rápidas que 2:50/km são ignoradas, porque quase sempre são erro de GPS. Corridas lentas e caminhadas registradas como corrida contam normalmente, como no Strava. Marcas perto ou abaixo do recorde mundial também são descartadas.

## Como as marcas são calculadas
A lista de corridas não traz as marcas. Para cada corrida de 5 km ou mais, o Worker busca o detalhe da atividade, onde o Strava informa os "best efforts". Para não estourar o limite da API (1.000 leituras por dia), ele busca até 40 por vez e até 500 por dia. Na primeira vez, com o clube todo conectado, as marcas de 2026 levam alguns dias para aparecer completas. O painel avisa quantas faltam. Depois disso, cada corrida nova é processada em minutos.
- Quem quiser sair clica em "Sair do painel", ou revoga o acesso no Strava. Os dados são apagados na hora.

## Passo a passo

### 1. Criar o app no Strava
1. Acesse https://www.strava.com/settings/api e crie um app.
2. Em **Authorization Callback Domain**, coloque o domínio do Worker, por exemplo `sh-runners-painel.seu-subdominio.workers.dev`. Ele só existe depois do passo 3, então dá para voltar aqui e editar.
3. Anote o **Client ID** e o **Client Secret**.

**Limite de atletas:** todo app novo começa aceitando só 1 atleta (você). No painel da API dá para subir sozinho para **até 10 atletas** no Standard Tier, o que pode exigir assinatura. Para o clube inteiro, envie o formulário de revisão do Strava Developer Program e explique que é um painel de clube, sem fins comerciais e só com quem consentir. A aprovação pode levar semanas.

### 2. Subir o repositório no GitHub
1. Crie um repositório chamado `sh-runners-painel` e envie estes arquivos.
2. Vá em **Settings → Pages** e escolha **Deploy from a branch**, branch `main`, pasta `/docs`.
3. A página fica em `https://shrunners.github.io` (repositório `shrunners/shrunners.github.io`). Até o Worker estar configurado, ela mostra dados de exemplo, com nomes fictícios.

### 3. Publicar o Worker (Cloudflare, plano gratuito)
Você precisa do Node.js instalado.
```bash
cd worker
npx wrangler login
npx wrangler kv namespace create DB      # copie o "id" para o wrangler.toml
npx wrangler secret put STRAVA_CLIENT_SECRET
npx wrangler secret put ADMIN_KEY        # qualquer senha sua, para forçar atualização
npx wrangler deploy
```
No `wrangler.toml`, preencha `STRAVA_CLIENT_ID`, `PAGES_URL` (o link do passo 2, sem barra no final) e o `id` do KV. Depois do deploy, o terminal mostra o endereço do Worker.

### 4. Ligar uma ponta à outra
1. Em `docs/config.js`, coloque o endereço do Worker em `WORKER_URL` e faça commit.
2. No app do Strava, confira se o **Authorization Callback Domain** é o domínio do Worker.
3. Abra `.../conectar.html`, conecte o seu Strava e veja seus dados aparecerem no painel.
4. O Worker roda a cada 15 minutos: relê a lista de cada atleta a cada 6 horas e vai buscando as marcas. Para forçar uma atualização, abra `https://SEU-WORKER/admin/sync?key=SUA_ADMIN_KEY`.

### 5. Divulgar no clube
Mande o link `https://shrunners.github.io/conectar.html`. Cada pessoa clica em "Conectar com Strava" e autoriza. É isso.

## Antes de divulgar
- **Regras do Strava:** a política da API proíbe mostrar os dados de um atleta para outras pessoas, mesmo com consentimento. Este painel mostra só totais, para quem aceitou explicitamente, mas o ideal é confirmar com o Strava (developers@strava.com) ao pedir o aumento de limite. Se o Strava não aprovar, o risco é ter o acesso do app revogado.
- **Marca:** o Strava exige o botão oficial "Connect with Strava" e o selo "Powered by Strava" (https://developers.strava.com/guidelines/). Baixe as imagens oficiais e troque o texto nos dois HTML.
- O ano vira sozinho: em janeiro o painel começa do zero.

## Página do atleta: estatística usada
- Tendência de volume: regressão linear dos km semanais (semanas fechadas), com IC 95% da inclinação, R² e p-valor.
- Projeção até 31/12: km já corridos + soma da tendência nos dias restantes, com intervalo de previsão de 95%.
- Pace: regressão linear do pace de cada corrida contra a data (caminhadas acima de 12:00/km ficam fora).
- Início × agora: teste t de Welch entre as primeiras e as últimas 13 semanas do período.
- As funções ficam em `docs/stats.js` e foram conferidas contra o SciPy.

## Ideias para depois
- Ranking por mês e comparação do mesmo período entre anos (ex.: jan–mar 2026 x jan–mar 2027).
- Webhook do Strava para atualizar na hora, em vez de a cada 6 horas.

## Publicação do Worker

O Worker `shrunners-api` está ligado a este repositório pela Cloudflare (Workers Builds): todo envio ao `main` roda `npx wrangler deploy` na pasta `worker/`, usando `worker/wrangler.toml`. O Client Secret do Strava fica guardado como segredo na Cloudflare, não no repositório.
