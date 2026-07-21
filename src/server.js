import 'dotenv/config'
import express from 'express'
import { createApplication } from './app.js'
import { loadConfig } from './config.js'
import { connectDatabase, ensureNodeIndexes } from './database.js'
import { UserRepository } from './repositories/user-repository.js'
import { ensureInitialAdmin } from './services/bootstrap-service.js'

let application = null
let connection = null
const startup = {
  phase: 'http_starting',
  error: null,
}

process.on('uncaughtException', error => {
  log('error', 'uncaught_exception', { error: serializeError(error) })
  process.exit(1)
})
process.on('unhandledRejection', error => {
  log('error', 'unhandled_rejection', { error: serializeError(error) })
  process.exit(1)
})

const gateway = express()
gateway.disable('x-powered-by')
gateway.get('/health/live', (_request, response) => {
  response.json({ status: 'ok', phase: startup.phase })
})
gateway.use((request, response) => {
  if (application) return application(request, response)
  response.status(503).json({
    status: 'unavailable',
    error: {
      code: startup.error ? 'startup_failed' : 'application_starting',
      message: startup.error
        ? 'A aplicacao nao conseguiu concluir a inicializacao'
        : 'A aplicacao ainda esta inicializando',
      phase: startup.phase,
    },
  })
})

const port = resolvePort(process.env.PORT)
const server = gateway.listen(port, '0.0.0.0', () => {
  log('info', 'http_server_listening', { port, node_version: process.version })
  void initialize()
})

async function initialize() {
  try {
    startup.phase = 'configuration_loading'
    log('info', startup.phase)
    const config = loadConfig()

    startup.phase = 'database_connecting'
    log('info', startup.phase, {
      database: config.mongodbDatabase,
      timeout_ms: config.mongodbServerSelectionTimeoutMs,
    })
    connection = await connectDatabase(config)
    log('info', 'database_connected')

    startup.phase = 'database_indexes_creating'
    log('info', startup.phase)
    await ensureNodeIndexes(connection.database)

    startup.phase = 'admin_bootstrap'
    log('info', startup.phase, { configured: Boolean(config.initialAdminUsername) })
    const users = new UserRepository(connection.database.collection('users'))
    await ensureInitialAdmin(config, users)

    application = createApplication({
      config,
      database: connection.database,
      ping: () => connection.ping(),
      repositories: { users },
    })
    startup.phase = 'ready'
    log('info', 'application_started', {
      port,
      environment: config.environment,
    })
  } catch (error) {
    startup.error = error
    log('error', 'application_startup_failed', {
      phase: startup.phase,
      error: serializeError(error),
    })
  }
}

async function shutdown(signal) {
  log('info', 'application_stopping', { signal })
  server.close(async error => {
    await connection?.close()
    process.exit(error ? 1 : 0)
  })
  setTimeout(() => process.exit(1), 10000).unref()
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))

function resolvePort(value) {
  const parsed = Number(value ?? 3000)
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535) return parsed
  log('warn', 'invalid_port_using_default', { received: String(value), port: 3000 })
  return 3000
}

function log(level, message, details = {}) {
  const output = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...details,
  })
  if (level === 'error') console.error(output)
  else console.log(output)
}

function serializeError(error) {
  if (!(error instanceof Error)) return { name: 'UnknownError', message: redact(String(error)) }
  return {
    name: error.name,
    message: redact(error.message),
    ...(typeof error.code === 'string' || typeof error.code === 'number' ? { code: error.code } : {}),
    ...(Array.isArray(error.issues)
      ? { issues: error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message })) }
      : {}),
    ...(error.cause instanceof Error
      ? { cause: { name: error.cause.name, message: redact(error.cause.message) } }
      : {}),
  }
}

function redact(value) {
  return value.replace(/mongodb(?:\+srv)?:\/\/[^\s"']+/gi, '[REDACTED_MONGODB_URL]')
}
