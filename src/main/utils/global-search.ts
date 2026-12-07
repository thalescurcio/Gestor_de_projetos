import type Database from 'better-sqlite3'
import type { GlobalSearchMatch, GlobalSearchResults } from '../../shared/global-search'
import type { Project } from '../../shared/project'

const maxResultsPerGroup = 5

interface GlobalSearchRow {
  result_type: string
  result_id: number
  title: string
  project_id: number
  project_name: string
  project_description: string
  project_status: string
  project_created_at: string
  project_updated_at: string
}

const searchQuery = `
  SELECT * FROM (
    SELECT 'project' AS result_type, p.id AS result_id, p.name AS title,
           p.id AS project_id, p.name AS project_name, p.description AS project_description,
           p.status AS project_status, p.created_at AS project_created_at,
           p.updated_at AS project_updated_at, project_search_fts.rank AS rank
    FROM project_search_fts
    JOIN projects p ON p.id = project_search_fts.rowid
    WHERE project_search_fts MATCH ?
    ORDER BY project_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'document' AS result_type, d.id AS result_id, d.original_name AS title,
           p.id AS project_id, p.name AS project_name, p.description AS project_description,
           p.status AS project_status, p.created_at AS project_created_at,
           p.updated_at AS project_updated_at, project_documents_search_fts.rank AS rank
    FROM project_documents_search_fts
    JOIN project_documents d ON d.id = project_documents_search_fts.rowid
    JOIN projects p ON p.id = d.project_id
    WHERE project_documents_search_fts MATCH ?
    ORDER BY project_documents_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'expense' AS result_type, e.id AS result_id, e.description AS title,
           p.id AS project_id, p.name AS project_name, p.description AS project_description,
           p.status AS project_status, p.created_at AS project_created_at,
           p.updated_at AS project_updated_at, project_expenses_search_fts.rank AS rank
    FROM project_expenses_search_fts
    JOIN project_expenses e ON e.id = project_expenses_search_fts.rowid
    JOIN projects p ON p.id = e.project_id
    WHERE project_expenses_search_fts MATCH ?
    ORDER BY project_expenses_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'bureaucraticStep' AS result_type, s.id AS result_id, s.title AS title,
           p.id AS project_id, p.name AS project_name, p.description AS project_description,
           p.status AS project_status, p.created_at AS project_created_at,
           p.updated_at AS project_updated_at, bureaucratic_steps_search_fts.rank AS rank
    FROM bureaucratic_steps_search_fts
    JOIN bureaucratic_steps s ON s.id = bureaucratic_steps_search_fts.rowid
    JOIN projects p ON p.id = s.project_id
    WHERE bureaucratic_steps_search_fts MATCH ?
    ORDER BY bureaucratic_steps_search_fts.rank
    LIMIT ?
  )
`

export function searchGlobalDatabase(
  database: Database.Database,
  term: string
): GlobalSearchResults {
  const searchExpression = createSearchExpression(term)
  if (!searchExpression) return emptyGlobalSearchResults()

  const rows = database
    .prepare<[string, number, string, number, string, number, string, number], GlobalSearchRow>(
      searchQuery
    )
    .all(
      searchExpression,
      maxResultsPerGroup,
      searchExpression,
      maxResultsPerGroup,
      searchExpression,
      maxResultsPerGroup,
      searchExpression,
      maxResultsPerGroup
    )

  const results = emptyGlobalSearchResults()
  for (const row of rows) {
    const project = toProject(row)
    if (row.result_type === 'project') {
      results.projects.push(project)
      continue
    }

    const match: GlobalSearchMatch = {
      id: row.result_id,
      title: row.title,
      project
    }

    switch (row.result_type) {
      case 'document':
        results.documents.push(match)
        break
      case 'expense':
        results.expenses.push(match)
        break
      case 'bureaucraticStep':
        results.bureaucraticSteps.push(match)
        break
      default:
        throw new Error(`Tipo de resultado de busca desconhecido: ${row.result_type}`)
    }
  }

  return results
}

function createSearchExpression(term: string): string | null {
  if (term.trim().length < 2) return null

  const normalizedTerm = term.normalize('NFD').replace(/\p{M}/gu, '')
  const tokens = normalizedTerm.match(/[\p{L}\p{N}]+/gu)?.filter((token) => token.length >= 2)
  if (!tokens || tokens.length === 0) return null

  return tokens
    .slice(0, 6)
    .map((token) => `"${token}"*`)
    .join(' AND ')
}

function emptyGlobalSearchResults(): GlobalSearchResults {
  return {
    projects: [],
    documents: [],
    expenses: [],
    bureaucraticSteps: []
  }
}

function toProject(row: GlobalSearchRow): Project {
  return {
    id: row.project_id,
    name: row.project_name,
    description: row.project_description,
    status: row.project_status,
    created_at: row.project_created_at,
    updated_at: row.project_updated_at
  }
}
