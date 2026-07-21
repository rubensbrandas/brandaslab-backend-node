import { AppError } from './errors.js'

export function parse(schema, value) {
  const result = schema.safeParse(value)
  if (result.success) return result.data
  throw new AppError('Dados de entrada invalidos', {
    status: 422,
    code: 'validation_error',
    details: { errors: result.error.issues },
  })
}
