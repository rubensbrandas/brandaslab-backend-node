import { randomUUID } from 'node:crypto'
import { conflict } from '../errors.js'

export class UserRepository {
  constructor(collection) {
    this.collection = collection
  }

  async create({ username, passwordHash, role = 'user' }) {
    const now = new Date()
    const document = {
      _id: randomUUID(),
      username: normalizeDisplayUsername(username),
      username_key: normalizeUsername(username),
      password_hash: passwordHash,
      role,
      active: true,
      created_at: now,
      updated_at: now,
      last_login_at: null,
    }
    try {
      await this.collection.insertOne(document)
    } catch (error) {
      if (error?.code === 11000) throw conflict('Este nome de usuario ja esta em uso')
      throw error
    }
    return document
  }

  findByUsername(username) {
    return this.collection.findOne({ username_key: normalizeUsername(username) })
  }

  findById(userId) {
    return this.collection.findOne({ _id: userId })
  }

  async list({ page, pageSize }) {
    const [total, users] = await Promise.all([
      this.collection.countDocuments({}),
      this.collection
        .find({}, { projection: { password_hash: 0, username_key: 0 } })
        .sort({ created_at: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ])
    return { users, total }
  }

  async update(userId, changes) {
    const updates = { updated_at: new Date() }
    if (changes.username !== undefined) {
      updates.username = normalizeDisplayUsername(changes.username)
      updates.username_key = normalizeUsername(changes.username)
    }
    if (changes.role !== undefined) updates.role = changes.role
    if (changes.active !== undefined) updates.active = changes.active
    try {
      const result = await this.collection.updateOne({ _id: userId }, { $set: updates })
      if (result.matchedCount === 0) return null
    } catch (error) {
      if (error?.code === 11000) throw conflict('Este nome de usuario ja esta em uso')
      throw error
    }
    return this.findById(userId)
  }

  async setPassword(userId, passwordHash) {
    const result = await this.collection.updateOne(
      { _id: userId },
      { $set: { password_hash: passwordHash, updated_at: new Date() } },
    )
    return result.matchedCount === 1
  }

  async recordLogin(userId) {
    await this.collection.updateOne(
      { _id: userId },
      { $set: { last_login_at: new Date(), updated_at: new Date() } },
    )
  }

  countOtherActiveAdmins(userId) {
    return this.collection.countDocuments({ _id: { $ne: userId }, role: 'admin', active: true })
  }
}

export function normalizeUsername(value) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('und')
}

function normalizeDisplayUsername(value) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ')
}

export function publicUser(user) {
  return {
    id: String(user._id),
    username: user.username,
    role: user.role,
    active: user.active,
    created_at: user.created_at,
    updated_at: user.updated_at,
    last_login_at: user.last_login_at ?? null,
  }
}
