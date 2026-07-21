import { randomUUID } from 'node:crypto'
import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { AppError } from './errors.js'
import { createRequireAuth, requireAdmin } from './middleware/auth.js'
import { ArticleRepository } from './repositories/article-repository.js'
import { UserRepository } from './repositories/user-repository.js'
import { createArticlesRouter } from './routes/articles.js'
import { createAuthRouter } from './routes/auth.js'
import { createUsersRouter } from './routes/users.js'
import { createTokenService } from './services/token-service.js'

export function createApplication({ config, database, ping, repositories = {} }) {
  const app = express()
  if (config.trustProxy) app.set('trust proxy', 1)

  const articles = repositories.articles ?? new ArticleRepository(database.collection('articles'))
  const users = repositories.users ?? new UserRepository(database.collection('users'))
  const tokens = repositories.tokens ?? createTokenService(config)
  const requireAuth = createRequireAuth({ tokens, users })

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(cors({
    credentials: false,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-ID'],
    origin(origin, callback) {
      if (!origin || config.corsOrigins.includes(origin)) return callback(null, true)
      callback(new AppError('Origem nao permitida', { status: 403, code: 'cors_denied' }))
    },
  }))
  app.use(express.json({ limit: '32kb' }))
  app.use((request, response, next) => {
    request.id = sanitizeRequestId(request.get('x-request-id')) || randomUUID()
    response.set('X-Request-ID', request.id)
    const startedAt = performance.now()
    response.on('finish', () => {
      console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'info',
        message: 'request_completed',
        request_id: request.id,
        method: request.method,
        path: request.path,
        status: response.statusCode,
        duration_ms: Math.round((performance.now() - startedAt) * 100) / 100,
      }))
    })
    next()
  })

  app.get('/health', async (_request, response) => {
    await ping()
    response.json({ status: 'ok', services: { mongodb: 'ok' } })
  })

  app.use(rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: request => config.environment === 'test' || request.path === '/health',
    message: { error: { code: 'rate_limited', message: 'Limite de requisicoes excedido' } },
  }))

  app.get('/', (_request, response) => {
    response.json({ name: 'Brandaslab Node API', version: '0.1.0', status: 'ok' })
  })
  app.get('/sources', (_request, response) => {
    response.json([{
      id: 'pubmed',
      name: 'PubMed',
      description: 'Literatura biomedica e ciencias da vida.',
      api_database: 'pubmed',
      endpoints: ['esearch', 'esummary', 'efetch'],
      normalization: 'complete',
      enabled: true,
      official_url: 'https://pubmed.ncbi.nlm.nih.gov/',
    }])
  })
  app.use('/articles', createArticlesRouter({ articles }))
  app.use('/auth', createAuthRouter({ config, tokens, users, requireAuth }))
  app.use('/users', createUsersRouter({ users, requireAuth, requireAdmin }))

  app.use((_request, _response, next) => {
    next(new AppError('Rota nao encontrada', { status: 404, code: 'not_found' }))
  })
  app.use((error, request, response, _next) => {
    const expected = error instanceof AppError
    const malformedJson = error instanceof SyntaxError && error.status === 400 && 'body' in error
    const status = expected ? error.status : malformedJson ? 400 : isMongoUnavailable(error) ? 503 : 500
    const code = expected ? error.code
      : malformedJson ? 'invalid_json'
        : status === 503 ? 'database_unavailable' : 'internal_error'
    const message = expected ? error.message
      : malformedJson ? 'JSON invalido'
        : status === 503 ? 'Banco de dados indisponivel'
          : 'Erro interno inesperado'
    if (!expected && !malformedJson) {
      console.error(JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        message: 'unhandled_exception',
        request_id: request.id,
        error: error?.stack ?? String(error),
      }))
    }
    if (status === 401) response.set('WWW-Authenticate', 'Bearer')
    response.status(status).json({
      error: {
        code,
        message,
        ...(expected && error.details ? { details: error.details } : {}),
      },
    })
  })
  return app
}

function sanitizeRequestId(value) {
  if (!value) return null
  return value.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 100) || null
}

function isMongoUnavailable(error) {
  return ['MongoServerSelectionError', 'MongoNetworkError', 'MongoTimeoutError'].includes(error?.name)
}
