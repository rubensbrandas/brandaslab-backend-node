import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { unauthorized } from '../errors.js'
import { publicUser } from '../repositories/user-repository.js'
import { verifyPassword } from '../services/password-service.js'
import { parse } from '../validation.js'

const loginSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(500),
}).strict()

export function createAuthRouter({ config, tokens, users, requireAuth }) {
  const router = Router()
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => config.environment === 'test',
    message: { error: { code: 'rate_limited', message: 'Muitas tentativas de login; tente novamente mais tarde' } },
  })

  router.post('/login', loginLimiter, async (request, response) => {
    const input = parse(loginSchema, request.body)
    const user = await users.findByUsername(input.username)
    const valid = user?.active && await verifyPassword(input.password, user.password_hash)
    if (!valid) throw unauthorized('Usuario ou senha invalidos')
    const { token, expiresInSeconds } = await tokens.issue(publicUser(user))
    await users.recordLogin(user._id)
    response.json({
      access_token: token,
      token_type: 'bearer',
      expires_in: expiresInSeconds,
      user: publicUser({ ...user, last_login_at: new Date() }),
    })
  })

  router.get('/me', requireAuth, (request, response) => {
    response.json(request.user)
  })

  return router
}
