import { forbidden, unauthorized } from '../errors.js'
import { publicUser } from '../repositories/user-repository.js'

export function createRequireAuth({ tokens, users }) {
  return async function requireAuth(request, _response, next) {
    try {
      const authorization = request.get('authorization') ?? ''
      const [scheme, token] = authorization.split(' ')
      if (scheme?.toLowerCase() !== 'bearer' || !token) throw unauthorized()
      const claims = await tokens.verify(token)
      const user = await users.findById(claims.userId)
      if (!user?.active) throw unauthorized('Usuario inativo ou inexistente')
      request.user = publicUser(user)
      next()
    } catch (error) {
      next(error)
    }
  }
}

export function requireAdmin(request, _response, next) {
  if (request.user?.role !== 'admin') return next(forbidden())
  next()
}
