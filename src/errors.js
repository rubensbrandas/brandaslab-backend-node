export class AppError extends Error {
  constructor(message, { status = 500, code = 'internal_error', details = undefined } = {}) {
    super(message)
    this.name = 'AppError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function notFound(message) {
  return new AppError(message, { status: 404, code: 'not_found' })
}

export function unauthorized(message = 'Autenticacao necessaria') {
  return new AppError(message, { status: 401, code: 'authentication_required' })
}

export function forbidden(message = 'Permissao insuficiente') {
  return new AppError(message, { status: 403, code: 'permission_denied' })
}

export function conflict(message) {
  return new AppError(message, { status: 409, code: 'conflict' })
}
