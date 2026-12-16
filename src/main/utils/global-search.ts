import type Database from 'better-sqlite3'
import type { GlobalSearchMatch, GlobalSearchResults } from '../../shared/global-search'
import type { Project } from '../../shared/project'

const maxResultsPerGroup = 5

interface GlobalSearchRow {
  result_type: string
  result_id: number
  title: string
  subtitle: string | null
  collaborator_id: number | null
  event_date: string | null
  project_id: number
  project_name: string
  project_description: string
  project_status: string
  project_created_at: string
  project_updated_at: string
}

const projectColumns = `p.id AS project_id, p.name AS project_name,
       p.description AS project_description, p.status AS project_status,
       p.created_at AS project_created_at, p.updated_at AS project_updated_at`

const searchQuery = `
  SELECT * FROM (
    SELECT 'project' AS result_type, p.id AS result_id, p.name AS title,
           NULL AS subtitle, NULL AS collaborator_id, NULL AS event_date,
           ${projectColumns}, project_search_fts.rank AS rank
    FROM project_search_fts
    JOIN projects p ON p.id = project_search_fts.rowid
    WHERE project_search_fts MATCH ?
    ORDER BY project_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'document' AS result_type, d.id AS result_id, d.original_name AS title,
           NULL AS subtitle, d.collaborator_id AS collaborator_id, NULL AS event_date,
           ${projectColumns}, project_documents_search_fts.rank AS rank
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
           NULL AS subtitle, NULL AS collaborator_id, NULL AS event_date,
           ${projectColumns}, project_expenses_search_fts.rank AS rank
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
           NULL AS subtitle, NULL AS collaborator_id, NULL AS event_date,
           ${projectColumns}, bureaucratic_steps_search_fts.rank AS rank
    FROM bureaucratic_steps_search_fts
    JOIN bureaucratic_steps s ON s.id = bureaucratic_steps_search_fts.rowid
    JOIN projects p ON p.id = s.project_id
    WHERE bureaucratic_steps_search_fts MATCH ?
    ORDER BY bureaucratic_steps_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'meeting' AS result_type, m.id AS result_id, m.title AS title,
           substr(m.report, 1, 90) AS subtitle, NULL AS collaborator_id, NULL AS event_date,
           ${projectColumns}, meeting_reports_search_fts.rank AS rank
    FROM meeting_reports_search_fts
    JOIN meeting_reports m ON m.id = meeting_reports_search_fts.rowid
    JOIN projects p ON p.id = m.project_id
    WHERE meeting_reports_search_fts MATCH ?
    ORDER BY meeting_reports_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'activity' AS result_type, a.id AS result_id, a.title AS title,
           COALESCE(c.name, 'Projeto') || ' · ' || a.activity_date || ' · ' ||
             substr(a.description, 1, 60) AS subtitle,
           a.collaborator_id AS collaborator_id, NULL AS event_date,
           ${projectColumns}, daily_activities_search_fts.rank AS rank
    FROM daily_activities_search_fts
    JOIN daily_activities a ON a.id = daily_activities_search_fts.rowid
    LEFT JOIN collaborators c ON c.id = a.collaborator_id
    JOIN projects p ON p.id = a.project_id
    WHERE daily_activities_search_fts MATCH ?
    ORDER BY daily_activities_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'collaborator' AS result_type, c.id AS result_id, c.name AS title,
           c.role AS subtitle, c.id AS collaborator_id, NULL AS event_date,
           ${projectColumns}, collaborators_search_fts.rank AS rank
    FROM collaborators_search_fts
    JOIN collaborators c ON c.id = collaborators_search_fts.rowid
    JOIN project_collaborators pc ON pc.collaborator_id = c.id
    JOIN projects p ON p.id = pc.project_id
    WHERE collaborators_search_fts MATCH ?
    ORDER BY collaborators_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'task' AS result_type, t.id AS result_id, t.title AS title,
           COALESCE(c.name, 'Projeto') || ' · prazo ' || t.due_date AS subtitle,
           t.collaborator_id AS collaborator_id, NULL AS event_date,
           ${projectColumns}, collaborator_tasks_search_fts.rank AS rank
    FROM collaborator_tasks_search_fts
    JOIN collaborator_tasks t ON t.id = collaborator_tasks_search_fts.rowid
    LEFT JOIN collaborators c ON c.id = t.collaborator_id
    JOIN projects p ON p.id = t.project_id
    WHERE collaborator_tasks_search_fts MATCH ?
    ORDER BY collaborator_tasks_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'event' AS result_type, e.id AS result_id, e.title AS title,
           e.event_date || ' · ' || e.event_time AS subtitle,
           NULL AS collaborator_id, e.event_date AS event_date,
           ${projectColumns}, project_events_search_fts.rank AS rank
    FROM project_events_search_fts
    JOIN project_events e ON e.id = project_events_search_fts.rowid
    JOIN projects p ON p.id = e.project_id
    WHERE project_events_search_fts MATCH ?
    ORDER BY project_events_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'quotation' AS result_type, q.id AS result_id, q.product_name AS title,
           q.platform AS subtitle, NULL AS collaborator_id, NULL AS event_date,
           ${projectColumns}, quotations_search_fts.rank AS rank
    FROM quotations_search_fts
    JOIN quotations q ON q.id = quotations_search_fts.rowid
    JOIN projects p ON p.id = q.project_id
    WHERE quotations_search_fts MATCH ?
    ORDER BY quotations_search_fts.rank
    LIMIT ?
  )
  UNION ALL
  SELECT * FROM (
    SELECT 'reference' AS result_type, r.id AS result_id, r.title AS title,
           COALESCE(r.url, r.original_name) AS subtitle,
           NULL AS collaborator_id, NULL AS event_date,
           ${projectColumns}, project_references_search_fts.rank AS rank
    FROM project_references_search_fts
    JOIN project_references r ON r.id = project_references_search_fts.rowid
    JOIN projects p ON p.id = r.project_id
    WHERE project_references_search_fts MATCH ?
    ORDER BY project_references_search_fts.rank
    LIMIT ?
  )
`

const searchGroupCount = 11

export function searchGlobalDatabase(
  database: Database.Database,
  term: string
): GlobalSearchResults {
  const searchExpression = createSearchExpression(term)
  if (!searchExpression) return emptyGlobalSearchResults()

  const searchParams: Array<string | number> = []
  for (let index = 0; index < searchGroupCount; index += 1) {
    searchParams.push(searchExpression, maxResultsPerGroup)
  }

  const rows = database
    .prepare<Array<string | number>, GlobalSearchRow>(searchQuery)
    .all(...searchParams)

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
      subtitle: row.subtitle,
      collaboratorId: row.collaborator_id,
      eventDate: row.event_date,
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
      case 'meeting':
        results.meetings.push(match)
        break
      case 'activity':
        results.activities.push(match)
        break
      case 'collaborator':
        results.collaborators.push(match)
        break
      case 'task':
        results.tasks.push(match)
        break
      case 'event':
        results.events.push(match)
        break
      case 'quotation':
        results.quotations.push(match)
        break
      case 'reference':
        results.references.push(match)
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
    bureaucraticSteps: [],
    meetings: [],
    activities: [],
    collaborators: [],
    tasks: [],
    events: [],
    quotations: [],
    references: []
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
