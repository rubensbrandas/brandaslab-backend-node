import { Router } from 'express'
import { z } from 'zod'
import { AppError, notFound } from '../errors.js'
import { presentArticle } from '../services/article-presenter.js'
import { parse } from '../validation.js'

const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const querySchema = z.object({
  query: z.string().trim().min(1).max(300).optional(),
  category: z.string().trim().min(1).max(200).optional(),
  topic: z.string().trim().min(1).max(200).optional(),
  author: z.string().trim().min(1).max(200).optional(),
  journal: z.string().trim().min(1).max(200).optional(),
  publication_date_from: dateText.optional(),
  publication_date_to: dateText.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  language: z.enum(['en', 'pt']).default('en'),
})

export function createArticlesRouter({ articles }) {
  const router = Router()

  router.get('/categories', async (request, response) => {
    const input = parse(z.object({
      query: z.string().trim().min(1).max(200).optional(),
      min_count: z.coerce.number().int().min(1).max(1000000).default(1),
      page: z.coerce.number().int().min(1).max(10000).default(1),
      page_size: z.coerce.number().int().min(1).max(100).default(20),
    }), request.query)
    const result = await articles.listCategories({
      query: input.query,
      minCount: input.min_count,
      page: input.page,
      pageSize: input.page_size,
    })
    response.json({
      items: result.items,
      page: result.page,
      page_size: result.pageSize,
      total: result.total,
      total_pages: result.total ? Math.ceil(result.total / result.pageSize) : 0,
      total_articles: result.totalArticles,
      categorized_articles: result.categorizedArticles,
      uncategorized_articles: result.uncategorizedArticles,
    })
  })

  router.get('/', async (request, response) => {
    const input = parse(querySchema, request.query)
    const publicationDateFrom = input.publication_date_from
      ? new Date(`${input.publication_date_from}T00:00:00.000Z`) : null
    const publicationDateTo = input.publication_date_to
      ? new Date(`${input.publication_date_to}T23:59:59.999Z`) : null
    if (publicationDateFrom && publicationDateTo && publicationDateFrom > publicationDateTo) {
      throw new AppError('publication_date_from deve ser anterior ou igual a publication_date_to', {
        status: 422,
        code: 'invalid_input',
      })
    }

    const { documents, total } = await articles.list({
      query: input.query,
      category: input.category,
      topic: input.topic,
      author: input.author,
      journal: input.journal,
      publicationDateFrom,
      publicationDateTo,
      page: input.page,
      pageSize: input.page_size,
    })
    response.json({
      items: documents.map(document => presentArticle(document, input.language)),
      page: input.page,
      page_size: input.page_size,
      total,
      total_pages: total ? Math.ceil(total / input.page_size) : 0,
    })
  })

  router.get('/:articleId', async (request, response) => {
    const { articleId } = parse(z.object({ articleId: z.string().min(1).max(100) }), request.params)
    const { language } = parse(z.object({ language: z.enum(['en', 'pt']).default('en') }), request.query)
    const article = await articles.getById(articleId)
    if (!article) throw notFound('Artigo nao encontrado')
    response.json(presentArticle(article, language))
  })

  return router
}
