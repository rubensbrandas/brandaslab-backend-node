import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApplication } from '../src/app.js'
import { publicUser } from '../src/repositories/user-repository.js'
import { hashPassword } from '../src/services/password-service.js'

const config = {
  environment: 'test', trustProxy: false, corsOrigins: ['https://frontend.example'],
  jwtSecret: 'a-test-secret-with-at-least-thirty-two-characters',
  jwtExpirationMinutes: 60, jwtIssuer: 'test-api', jwtAudience: 'test-frontend',
}

class MemoryUsers {
  constructor() { this.users = new Map() }
  async create({ username, passwordHash, role = 'user' }) {
    const now = new Date()
    const user = { _id: `user-${this.users.size + 1}`, username, password_hash: passwordHash, role, active: true, created_at: now, updated_at: now, last_login_at: null }
    this.users.set(user._id, user)
    return user
  }
  async findByUsername(username) { return [...this.users.values()].find(user => user.username.toLowerCase() === username.toLowerCase()) ?? null }
  async findById(id) { return this.users.get(id) ?? null }
  async recordLogin(id) { this.users.get(id).last_login_at = new Date() }
  async list() { return { users: [...this.users.values()], total: this.users.size } }
  async update(id, changes) { Object.assign(this.users.get(id), changes, { updated_at: new Date() }); return this.users.get(id) }
  async setPassword(id, passwordHash) { const user = this.users.get(id); if (!user) return false; user.password_hash = passwordHash; return true }
  async countOtherActiveAdmins(id) { return [...this.users.values()].filter(user => user._id !== id && user.active && user.role === 'admin').length }
}

class MemoryArticles {
  constructor() {
    this.article = {
      _id: 'article-1', external_id: '123', source: 'NCBI', database: 'pubmed',
      title: 'CRISPR study', abstract: 'Abstract', authors: ['Ana Silva'], language: 'eng',
      source_url: 'https://pubmed.ncbi.nlm.nih.gov/123/', collected_at: new Date(),
      created_at: new Date(), updated_at: new Date(), topics: ['CRISPR'],
      categories: ['Gene Editing'],
    }
    this.lastListInput = null
  }
  async list(input) { this.lastListInput = input; return { documents: [this.article], total: 1 } }
  async listCategories() {
    return {
      items: [{ key: 'gene editing', name: 'Gene Editing', count: 1 }],
      page: 1, pageSize: 20, total: 1, totalArticles: 1,
      categorizedArticles: 1, uncategorizedArticles: 0,
    }
  }
  async getById(id) { return id === this.article._id ? this.article : null }
}

describe('HTTP API', () => {
  let app
  let users

  beforeEach(async () => {
    users = new MemoryUsers()
    await users.create({ username: 'admin', passwordHash: await hashPassword('a-secure-admin-password'), role: 'admin' })
    app = createApplication({
      config,
      database: null,
      ping: async () => undefined,
      repositories: { users, articles: new MemoryArticles() },
    })
  })

  it('serves health and Python-collected articles without authentication', async () => {
    const health = await request(app).get('/health')
    const articles = await request(app).get('/articles?page=1&page_size=24&language=pt')
    expect(health.status).toBe(200)
    expect(articles.status).toBe(200)
    expect(articles.body.total).toBe(1)
    expect(articles.body.items[0].id).toBe('article-1')
    expect(articles.body.items[0].translation_status).toBe('unavailable')
  })

  it('serves global scientific category counts and filters articles by category', async () => {
    const categories = await request(app).get('/articles/categories')
    const articles = await request(app).get('/articles?category=Gene%20Editing')

    expect(categories.status).toBe(200)
    expect(categories.body.total_articles).toBe(1)
    expect(categories.body.items).toEqual([
      { key: 'gene editing', name: 'Gene Editing', count: 1 },
    ])
    expect(articles.status).toBe(200)
    expect(articles.body.items[0].categories).toEqual(['Gene Editing'])
  })

  it('authenticates, validates JWT and restricts user management to admins', async () => {
    expect((await request(app).get('/users')).status).toBe(401)
    const login = await request(app).post('/auth/login').send({ username: 'admin', password: 'a-secure-admin-password' })
    expect(login.status).toBe(200)
    const token = login.body.access_token
    const me = await request(app).get('/auth/me').set('Authorization', `Bearer ${token}`)
    expect(me.status).toBe(200)
    expect(me.body.username).toBe('admin')

    const created = await request(app)
      .post('/users')
      .set('Authorization', `Bearer ${token}`)
      .send({ username: 'researcher', password: 'a-secure-user-password', role: 'user' })
    expect(created.status).toBe(201)
    expect(publicUser(await users.findById(created.body.id)).role).toBe('user')
  })

  it('uses the centralized validation and error envelope', async () => {
    const invalid = await request(app).get('/articles?page=0')
    const missing = await request(app).get('/articles/missing')
    expect(invalid.status).toBe(422)
    expect(invalid.body.error.code).toBe('validation_error')
    expect(missing.status).toBe(404)
    expect(missing.body.error.code).toBe('not_found')
  })
})
