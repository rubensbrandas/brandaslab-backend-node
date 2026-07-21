import { jwtVerify, SignJWT } from 'jose'
import { unauthorized } from '../errors.js'

export function createTokenService(config) {
  const secret = new TextEncoder().encode(config.jwtSecret)
  return {
    async issue(user) {
      const expiresInSeconds = config.jwtExpirationMinutes * 60
      const token = await new SignJWT({ role: user.role, type: 'access' })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setSubject(user.id)
        .setIssuer(config.jwtIssuer)
        .setAudience(config.jwtAudience)
        .setIssuedAt()
        .setExpirationTime(`${expiresInSeconds}s`)
        .sign(secret)
      return { token, expiresInSeconds }
    },

    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, secret, {
          algorithms: ['HS256'],
          issuer: config.jwtIssuer,
          audience: config.jwtAudience,
        })
        if (payload.type !== 'access' || typeof payload.sub !== 'string') throw new Error('invalid')
        return { userId: payload.sub, role: payload.role }
      } catch {
        throw unauthorized('Token de acesso invalido ou expirado')
      }
    },
  }
}
