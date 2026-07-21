import { ObjectId } from 'mongodb'

export class ArticleRepository {
  constructor(collection) {
    this.collection = collection
  }

  async list({ query, category, topic, author, journal, publicationDateFrom, publicationDateTo, page, pageSize }) {
    const filters = {}
    if (query) filters.$text = { $search: query }
    if (category) filters.category_keys = normalizedKey(category)
    if (topic) filters.topic_keys = normalizedKey(topic)
    if (author) filters.author_terms = normalizedKey(author)
    if (journal) filters.journal_key = { $regex: `^${escapeRegex(normalizedKey(journal))}` }
    if (publicationDateFrom || publicationDateTo) {
      filters.publication_date = {}
      if (publicationDateFrom) filters.publication_date.$gte = publicationDateFrom
      if (publicationDateTo) filters.publication_date.$lte = publicationDateTo
    }

    const [total, documents] = await Promise.all([
      this.collection.countDocuments(filters),
      this.collection
        .find(filters)
        .sort({ publication_date: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .toArray(),
    ])
    return { documents, total }
  }

  async listCategories({ query, minCount, page, pageSize }) {
    const categoryMatch = { count: { $gte: minCount } }
    if (query) categoryMatch._id = { $regex: escapeRegex(normalizedKey(query)) }

    const [aggregation, totalArticles, categorizedArticles] = await Promise.all([
      this.collection.aggregate([
        { $match: { 'category_keys.0': { $exists: true } } },
        { $project: { pairs: { $zip: { inputs: ['$category_keys', '$categories'] } } } },
        { $unwind: '$pairs' },
        {
          $group: {
            _id: { $arrayElemAt: ['$pairs', 0] },
            name: { $first: { $arrayElemAt: ['$pairs', 1] } },
            count: { $sum: 1 },
          },
        },
        { $match: categoryMatch },
        { $sort: { count: -1, name: 1 } },
        {
          $facet: {
            metadata: [{ $count: 'total' }],
            items: [
              { $skip: (page - 1) * pageSize },
              { $limit: pageSize },
              { $project: { _id: 0, key: '$_id', name: 1, count: 1 } },
            ],
          },
        },
      ]).toArray(),
      this.collection.countDocuments({}),
      this.collection.countDocuments({ 'category_keys.0': { $exists: true } }),
    ])
    const result = aggregation[0] ?? { metadata: [], items: [] }
    const total = result.metadata[0]?.total ?? 0
    return {
      items: result.items,
      page,
      pageSize,
      total,
      totalArticles,
      categorizedArticles,
      uncategorizedArticles: totalArticles - categorizedArticles,
    }
  }

  async getById(articleId) {
    const candidates = [articleId]
    if (ObjectId.isValid(articleId)) candidates.push(new ObjectId(articleId))
    return this.collection.findOne({ _id: { $in: candidates } })
  }
}

function normalizedKey(value) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('und')
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
