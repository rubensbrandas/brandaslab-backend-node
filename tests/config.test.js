import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/config.js'

const base = {
  NODE_ENV: 'test',
  MONGODB_URL: 'mongodb://example.test/database',
  JWT_SECRET: 'a-test-secret-with-at-least-thirty-two-characters',
}

describe('configuration', () => {
  it('parses CORS and numeric settings', () => {
    const config = loadConfig({
      ...base,
      PORT: '4321',
      CORS_ORIGINS: '["https://brandaslab.example","https://brandaslab.example"]',
    })
    expect(config.port).toBe(4321)
    expect(config.corsOrigins).toEqual(['https://brandaslab.example'])
  })

  it('rejects development secrets in production', () => {
    expect(() => loadConfig({
      ...base,
      NODE_ENV: 'production',
      JWT_SECRET: 'replace-with-a-random-secret-of-at-least-32-characters',
      CORS_ORIGINS: '["https://brandaslab.example"]',
    })).toThrow(/JWT_SECRET/)
  })

  it('uses safe application defaults with only the required production settings', () => {
    const config = loadConfig({
      MONGODB_URL: base.MONGODB_URL,
      JWT_SECRET: base.JWT_SECRET,
    })

    expect(config.environment).toBe('production')
    expect(config.port).toBe(3000)
    expect(config.mongodbDatabase).toBe('genomics_study')
    expect(config.corsOrigins).toEqual([
      'https://rubensbrandas.com',
      'https://www.rubensbrandas.com',
    ])
    expect(config.trustProxy).toBe(true)
  })

  it('accepts shared settings from the collector environment', () => {
    const config = loadConfig({
      APP_ENV: 'development',
      APP_PORT: '8000',
      LOG_LEVEL: 'INFO',
      MONGODB_URL: base.MONGODB_URL,
      JWT_SECRET: base.JWT_SECRET,
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: 'a-secure-admin-password',
    })

    expect(config.environment).toBe('development')
    expect(config.port).toBe(3000)
    expect(config.logLevel).toBe('info')
    expect(config.initialAdminUsername).toBeNull()
    expect(config.initialAdminPassword).toBeNull()
  })

  it('prefers Node and Hostinger variable names over legacy aliases', () => {
    const config = loadConfig({
      ...base,
      APP_ENV: 'development',
      PORT: '4321',
    })

    expect(config.environment).toBe('test')
    expect(config.port).toBe(4321)
  })
})
