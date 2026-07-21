import { hashPassword } from './password-service.js'

export async function ensureInitialAdmin(config, users) {
  if (!config.initialAdminUsername || !config.initialAdminPassword) return null
  const existing = await users.findByUsername(config.initialAdminUsername)
  if (existing) return existing
  return users.create({
    username: config.initialAdminUsername,
    passwordHash: await hashPassword(config.initialAdminPassword),
    role: 'admin',
  })
}
