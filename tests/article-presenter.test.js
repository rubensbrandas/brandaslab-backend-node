import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { presentArticle } from '../src/services/article-presenter.js'

describe('article presenter', () => {
  it('applies a cached Python translation with a matching source hash', () => {
    const title = 'Genome editing advances'
    const abstract = 'An English abstract.'
    const sourceHash = createHash('sha256').update(`${title}\0${abstract}`).digest('hex')
    const result = presentArticle({
      _id: 'article-1', external_id: '1', source: 'NCBI', database: 'pubmed',
      title, abstract, language: 'eng', source_url: 'https://pubmed.ncbi.nlm.nih.gov/1/',
      collected_at: new Date(), created_at: new Date(), updated_at: new Date(),
      categories: ['Gene Editing'],
      translations: { pt: { title: 'Avancos na edicao genomica', abstract: 'Resumo.', source_hash: sourceHash } },
    }, 'pt')

    expect(result.title).toBe('Avancos na edicao genomica')
    expect(result.abstract).toBe('Resumo.')
    expect(result.translation_status).toBe('translated')
    expect(result.display_language).toBe('pt')
    expect(result.categories).toEqual(['Gene Editing'])
    expect(result).not.toHaveProperty('translations')
  })
})
