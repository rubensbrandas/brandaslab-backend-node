# BrandasLab Node API

Backend publico do sistema. Ele foi desenhado para rodar como uma aplicacao Node.js comum na
Hostinger, sem Docker e sem VPS. O processo local em Python coleta e normaliza os artigos; esta API
le o resultado no MongoDB Atlas e cuida de login, JWT e usuarios.

```text
NCBI -> coletor Python local -> MongoDB Atlas <- API Node/Hostinger <- frontend
                               articles (Python escreve, Node le)
                               users    (somente Node gerencia)
```

## Responsabilidades

- `GET /articles` e `GET /articles/:id`: consulta publica dos artigos normalizados;
- `GET /articles/categories`: facetas cientificas globais, paginadas e com contagens;
- `POST /auth/login` e `GET /auth/me`: autenticacao com JWT HS256;
- `/users`: gestao de usuarios autenticada; listagem, criacao e administracao exigem `admin`;
- `GET /health`: verifica a conexao com o Atlas;
- nao coleta dados da NCBI e nao executa jobs em segundo plano.

Os documentos internos `raw_data` e `translations` nunca sao devolvidos diretamente. A API aplica
uma apresentacao explicita e somente usa uma traducao em cache quando seu hash ainda corresponde ao
titulo e resumo originais.

## Rodar localmente

Requer Node.js 24 e acesso de rede ao cluster Atlas.

```powershell
npm install
Copy-Item .env.example .env
npm start
```

Preencha `.env` com a URI real do Atlas, uma origem CORS exata e segredos fortes. Gere o JWT com,
por exemplo, `openssl rand -base64 48`. Nao versione o `.env`.

O `.env` do coletor Python tambem pode ser reutilizado como base: MongoDB, CORS e JWT usam os
mesmos nomes, e `APP_ENV` funciona como alias de `NODE_ENV`. `APP_PORT` e `ADMIN_*` pertencem ao
coletor e sao ignorados pelo Node; use `PORT` e `INITIAL_ADMIN_*` quando precisar configura-los.
Sem `PORT`, a API Node usa `3000`; na hospedagem, a variavel fornecida pela Hostinger tem prioridade.

Na primeira inicializacao, `INITIAL_ADMIN_USERNAME` e `INITIAL_ADMIN_PASSWORD` criam o admin se ele
ainda nao existir. A rotina e idempotente e nunca redefine a senha de um usuario existente. Depois
do primeiro acesso, crie os demais admins por `/users` e retire essas duas variaveis do ambiente.

```powershell
npm test
npm run check
```

## Variaveis de ambiente

| Variavel | Uso |
| --- | --- |
| `NODE_ENV` | Use `production` na Hostinger. |
| `PORT` | Porta HTTP; o provedor pode defini-la automaticamente. |
| `MONGODB_URL` | URI `mongodb+srv://` do usuario da API. |
| `MONGODB_DATABASE` | Banco compartilhado, por padrao `genomics_study`. |
| `CORS_ORIGINS` | Lista JSON ou CSV de origens exatas do frontend. |
| `TRUST_PROXY` | `true` atras do proxy HTTPS da Hostinger. |
| `JWT_SECRET` | Segredo aleatorio com pelo menos 32 caracteres. |
| `JWT_EXPIRATION_MINUTES` | Duracao do token, por padrao 480 minutos. |
| `JWT_ISSUER`, `JWT_AUDIENCE` | Validacoes adicionais do token. |
| `INITIAL_ADMIN_*` | Bootstrap opcional e temporario do primeiro admin. |

Em producao, a configuracao recusa segredo de exemplo e CORS vazio. Senhas usam bcrypt, o login
tem limite de tentativas, os tokens validam algoritmo/issuer/audience e as respostas usam headers de
seguranca via Helmet.

## MongoDB Atlas

Use credenciais separadas para reduzir impacto de um vazamento:

- coletor Python: escrita em `articles`, `monitored_topics` e `pipeline_runs`;
- API Node: leitura em `articles` e escrita em `users`.

Essas permissoes por colecao podem ser criadas com roles customizadas no Atlas. Nunca envie a URI
do Atlas ao frontend. Autorize na Network Access apenas os IPs necessarios; como o IP de saida da
hospedagem pode mudar, confirme com a Hostinger antes de fixar uma allowlist. TLS ja e usado pela URI
`mongodb+srv`.

## Deploy na Hostinger

A Hostinger documenta apps Node.js em planos Business e Cloud. Este diretorio deve ser a raiz de
um repositorio proprio (ou a raiz do ZIP enviado), para que `package.json` fique no primeiro nivel.

Use estas configuracoes no hPanel:

| Campo | Valor |
| --- | --- |
| Framework | `Express` |
| Versao Node.js | `24.x` |
| Diretorio raiz | `/` |
| Comando de build | `npm run build` |
| Comando de inicio | `npm start` |
| Arquivo de entrada, se solicitado | `src/server.js` |
| Porta | `3000` ou o valor de `PORT` fornecido pela plataforma |

No passo de variaveis de ambiente, importe `.env.production.example`, substitua todos os dominios,
segredos e dados de conexao e confirme que `NODE_ENV=production`. O arquivo e apenas um modelo e
nao contem credenciais reais. Nunca envie o `.env` local ao repositorio.

Antes do primeiro deploy:

1. autorize no Atlas a conexao originada pela Hostinger e use um usuario com os menores privilegios
   necessarios para `articles` e `users`;
2. configure em `CORS_ORIGINS` as origens HTTPS exatas do frontend, incluindo `www` e sem `www`
   somente quando ambas realmente existirem;
3. gere um `JWT_SECRET` aleatorio com pelo menos 32 caracteres;
4. use `INITIAL_ADMIN_*` apenas no primeiro acesso e remova essas duas variaveis depois que o admin
   estiver criado;
5. configure no frontend `VITE_API_BASE_URL` com o dominio HTTPS definitivo desta API.

O servidor escuta em `0.0.0.0` e respeita `PORT`, portanto nao precisa de Nginx, PM2 ou Docker dentro
da hospedagem gerenciada. O processo so passa a escutar depois de conectar ao Atlas e criar os
indices necessarios. Depois do deploy, valide nesta ordem:

```text
GET  /health
GET  /articles?page=1&page_size=1
POST /auth/login
GET  /auth/me
```

Se o deploy falhar antes de iniciar, confira primeiro os Runtime Logs, as variaveis obrigatorias e
a liberacao de rede no Atlas. Mudancas de variaveis no hPanel exigem um novo deploy para surtir efeito.

Documentacao oficial: <https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/>

## Endpoints

```text
GET    /health
GET    /sources
GET    /articles
GET    /articles/categories
GET    /articles/:articleId
POST   /auth/login
GET    /auth/me                       autenticado
GET    /users                         admin
POST   /users                         admin
PATCH  /users/:userId                 admin
PUT    /users/:userId/password        admin
PUT    /users/me/password             autenticado
```

Filtros de `/articles`: `query`, `category`, `topic`, `author`, `journal`, `publication_date_from`,
`publication_date_to`, `language`, `page` e `page_size`. O formato foi mantido compativel com o
frontend atual.

As categorias nao sao derivadas da consulta que coletou o artigo. O coletor grava em `categories`
somente keywords e descritores MeSH principais fornecidos pelo registro; os termos usados para
coleta ficam separados em `collection_topics` e nao sao expostos pela API publica.
