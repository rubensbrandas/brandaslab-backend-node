import { Router } from 'express'
import { z } from 'zod'
import { conflict, notFound, unauthorized } from '../errors.js'
import { publicUser } from '../repositories/user-repository.js'
import { hashPassword, verifyPassword } from '../services/password-service.js'
import { parse } from '../validation.js'

const createSchema = z.object({
  username: z.string().trim().min(3).max(100),
  password: z.string().min(12).max(500),
  role: z.enum(['admin', 'user']).default('user'),
}).strict()
const patchSchema = z.object({
  username: z.string().trim().min(3).max(100).optional(),
  role: z.enum(['admin', 'user']).optional(),
  active: z.boolean().optional(),
}).strict().refine(value => Object.keys(value).length > 0, 'Ao menos uma alteracao e necessaria')

export function createUsersRouter({ users, requireAuth, requireAdmin }) {
  const router = Router()
  router.use(requireAuth)

  router.get('/', requireAdmin, async (request, response) => {
    const input = parse(z.object({
      page: z.coerce.number().int().min(1).max(10000).default(1),
      page_size: z.coerce.number().int().min(1).max(100).default(20),
    }), request.query)
    const result = await users.list({ page: input.page, pageSize: input.page_size })
    response.json({
      items: result.users.map(publicUser),
      page: input.page,
      page_size: input.page_size,
      total: result.total,
      total_pages: result.total ? Math.ceil(result.total / input.page_size) : 0,
    })
  })

  router.post('/', requireAdmin, async (request, response) => {
    const input = parse(createSchema, request.body)
    const user = await users.create({
      username: input.username,
      passwordHash: await hashPassword(input.password),
      role: input.role,
    })
    response.status(201).json(publicUser(user))
  })

  router.patch('/:userId', requireAdmin, async (request, response) => {
    const { userId } = parse(z.object({ userId: z.string().min(1).max(100) }), request.params)
    const changes = parse(patchSchema, request.body)
    const current = await users.findById(userId)
    if (!current) throw notFound('Usuario nao encontrado')
    const removesActiveAdmin = current.active && current.role === 'admin'
      && (changes.active === false || changes.role === 'user')
    if (removesActiveAdmin && await users.countOtherActiveAdmins(userId) === 0) {
      throw conflict('O sistema deve manter ao menos um administrador ativo')
    }
    const updated = await users.update(userId, changes)
    response.json(publicUser(updated))
  })

  router.put('/me/password', async (request, response) => {
    const input = parse(z.object({
      current_password: z.string().min(1).max(500),
      new_password: z.string().min(12).max(500),
    }).strict(), request.body)
    const user = await users.findById(request.user.id)
    if (!user || !await verifyPassword(input.current_password, user.password_hash)) {
      throw unauthorized('Senha atual invalida')
    }
    await users.setPassword(user._id, await hashPassword(input.new_password))
    response.status(204).end()
  })

  router.put('/:userId/password', requireAdmin, async (request, response) => {
    const { userId } = parse(z.object({ userId: z.string().min(1).max(100) }), request.params)
    const { password } = parse(z.object({ password: z.string().min(12).max(500) }).strict(), request.body)
    if (!await users.setPassword(userId, await hashPassword(password))) {
      throw notFound('Usuario nao encontrado')
    }
    response.status(204).end()
  })

  return router
}
