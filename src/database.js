import { MongoClient, ServerApiVersion } from 'mongodb'

export async function connectDatabase(config) {
  const client = new MongoClient(config.mongodbUrl, {
    appName: 'brandaslab-node-api',
    // Atlas text indexes are not available when Stable API strict mode is
    // enabled. Keep API versioning without strict mode so $text searches work.
    serverApi: { version: ServerApiVersion.v1 },
    serverSelectionTimeoutMS: config.mongodbServerSelectionTimeoutMs,
    maxPoolSize: 20,
    minPoolSize: 0,
  })
  try {
    await client.connect()
    await client.db('admin').command({ ping: 1 })
    const database = client.db(config.mongodbDatabase)
    return {
      client,
      database,
      async ping() {
        await client.db('admin').command({ ping: 1 })
      },
      async close() {
        await client.close()
      },
    }
  } catch (error) {
    await client.close().catch(() => {})
    throw error
  }
}

export async function ensureNodeIndexes(database) {
  await database.collection('users').createIndexes([
    { key: { username_key: 1 }, unique: true, name: 'uq_users_username_key' },
    { key: { active: 1, role: 1 }, name: 'ix_users_active_role' },
    { key: { created_at: -1 }, name: 'ix_users_created_at' },
  ])
}
