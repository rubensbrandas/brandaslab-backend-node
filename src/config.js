import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  MONGODB_URL: z.string().min(1),
  MONGODB_DATABASE: z.string().trim().min(1).default('genomics_study'),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(10000),
  CORS_ORIGINS: z.string().optional(),
  TRUST_PROXY: z.string().optional(),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRATION_MINUTES: z.coerce.number().int().min(5).max(10080).default(480),
  JWT_ISSUER: z.string().trim().min(1).default('brandaslab-node-api'),
  JWT_AUDIENCE: z.string().trim().min(1).default('brandaslab-frontend'),
  INITIAL_ADMIN_USERNAME: z.string().trim().min(1).max(100).optional(),
  INITIAL_ADMIN_PASSWORD: z.string().min(12).max(500).optional(),
})

export function loadConfig(environment = process.env) {
  const values = envSchema.parse(normalizeEnvironment(environment))
  const corsOrigins = values.CORS_ORIGINS === undefined
    ? defaultCorsOrigins(values.NODE_ENV)
    : parseOrigins(values.CORS_ORIGINS)
  const initialAdminConfigured = Boolean(values.INITIAL_ADMIN_USERNAME || values.INITIAL_ADMIN_PASSWORD)
  if (initialAdminConfigured && !(values.INITIAL_ADMIN_USERNAME && values.INITIAL_ADMIN_PASSWORD)) {
    throw new Error('INITIAL_ADMIN_USERNAME e INITIAL_ADMIN_PASSWORD devem ser configurados juntos')
  }
  if (values.NODE_ENV === 'production') {
    if (values.JWT_SECRET.startsWith('replace-')) {
      throw new Error('JWT_SECRET de desenvolvimento nao pode ser usado em producao')
    }
    if (values.INITIAL_ADMIN_PASSWORD?.startsWith('replace-')) {
      throw new Error('INITIAL_ADMIN_PASSWORD de desenvolvimento nao pode ser usada em producao')
    }
    if (corsOrigins.length === 0) {
      throw new Error('CORS_ORIGINS nao pode ser vazio em producao')
    }
  }

  return Object.freeze({
    environment: values.NODE_ENV,
    port: values.PORT,
    logLevel: values.LOG_LEVEL,
    mongodbUrl: values.MONGODB_URL,
    mongodbDatabase: values.MONGODB_DATABASE,
    mongodbServerSelectionTimeoutMs: values.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
    corsOrigins,
    trustProxy: values.TRUST_PROXY === undefined
      ? values.NODE_ENV === 'production'
      : values.TRUST_PROXY.toLowerCase() === 'true',
    jwtSecret: values.JWT_SECRET,
    jwtExpirationMinutes: values.JWT_EXPIRATION_MINUTES,
    jwtIssuer: values.JWT_ISSUER,
    jwtAudience: values.JWT_AUDIENCE,
    initialAdminUsername: values.INITIAL_ADMIN_USERNAME ?? null,
    initialAdminPassword: values.INITIAL_ADMIN_PASSWORD ?? null,
  })
}

function defaultCorsOrigins(environment) {
  if (environment === 'production') {
    return ['https://rubensbrandas.com', 'https://www.rubensbrandas.com']
  }
  return ['http://localhost:5173']
}

function normalizeEnvironment(environment) {
  const values = { ...environment }

  // Reuse the collector's environment name. APP_PORT and ADMIN_* intentionally
  // remain collector-only so both services can run together and the Node API
  // keeps its stronger bootstrap-password validation.
  values.NODE_ENV ??= environment.APP_ENV

  if (typeof values.LOG_LEVEL === 'string') {
    values.LOG_LEVEL = values.LOG_LEVEL.trim().toLowerCase()
  }

  return values
}

function parseOrigins(rawValue) {
  const value = rawValue.trim()
  if (!value) return []
  if (value.startsWith('[')) {
    const parsed = JSON.parse(value)
    if (!Array.isArray(parsed) || parsed.some(item => typeof item !== 'string')) {
      throw new Error('CORS_ORIGINS deve ser uma lista JSON de URLs')
    }
    return [...new Set(parsed.map(item => item.trim()).filter(Boolean))]
  }
  return [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))]
}
