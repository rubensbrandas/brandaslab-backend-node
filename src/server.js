import 'dotenv/config'
import { createApplication } from './app.js'
import { loadConfig } from './config.js'
import { connectDatabase, ensureNodeIndexes } from './database.js'
import { UserRepository } from './repositories/user-repository.js'
import { ensureInitialAdmin } from './services/bootstrap-service.js'

const config = loadConfig()
const connection = await connectDatabase(config)
await ensureNodeIndexes(connection.database)
const users = new UserRepository(connection.database.collection('users'))
await ensureInitialAdmin(config, users)

const app = createApplication({
  config,
  database: connection.database,
  ping: () => connection.ping(),
  repositories: { users },
})
const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'info',
    message: 'application_started',
    port: config.port,
    environment: config.environment,
  }))
})

async function shutdown(signal) {
  console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'info',
    message: 'application_stopping',
    signal,
  }))
  server.close(async error => {
    await connection.close()
    process.exit(error ? 1 : 0)
  })
  setTimeout(() => process.exit(1), 10000).unref()
}

process.on('SIGTERM', () => void shutdown('SIGTERM'))
process.on('SIGINT', () => void shutdown('SIGINT'))
