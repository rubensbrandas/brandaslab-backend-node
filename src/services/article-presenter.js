import { createHash } from 'node:crypto'

export function presentArticle(document, targetLanguage = 'en') {
  const sourceLanguage = languageCode(document.language)
  const translation = document.translations?.[targetLanguage]
  const validTranslation = translation?.source_hash === sourceHash(document)
  const translated = sourceLanguage !== targetLanguage && validTranslation

  return {
    id: String(document._id),
    external_id: document.external_id,
    source: document.source,
    database: document.database,
    title: translated ? translation.title : document.title,
    abstract: translated ? (translation.abstract ?? null) : (document.abstract ?? null),
    authors: document.authors ?? [],
    journal: document.journal ?? null,
    publication_date: document.publication_date ?? null,
    publication_date_precision: document.publication_date_precision ?? null,
    publication_year: document.publication_year ?? null,
    publication_month: document.publication_month ?? null,
    doi: document.doi ?? null,
    pmid: document.pmid ?? null,
    pmcid: document.pmcid ?? null,
    keywords: document.keywords ?? [],
    topics: document.topics ?? [],
    categories: document.categories ?? [],
    language: document.language ?? null,
    publication_types: document.publication_types ?? [],
    source_url: String(document.source_url),
    collected_at: document.collected_at,
    created_at: document.created_at,
    updated_at: document.updated_at,
    display_language: translated ? targetLanguage : sourceLanguage,
    translation_status: sourceLanguage === targetLanguage
      ? 'original'
      : translated ? 'translated' : 'unavailable',
  }
}

function sourceHash(article) {
  return createHash('sha256')
    .update(`${article.title}\0${article.abstract ?? ''}`, 'utf8')
    .digest('hex')
}

function languageCode(value) {
  const normalized = String(value ?? 'en').trim().toLowerCase()
  return { eng: 'en', por: 'pt', 'pt-br': 'pt' }[normalized] ?? normalized
}
