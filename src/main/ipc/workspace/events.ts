import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  DeleteProjectEventInput,
  ProjectEvent,
  ProjectEventInput,
  ProjectEventType,
  UpdateProjectEventInput
} from '../../../shared/project-workspace'
import { assertProjectExists } from '../../db/assertions'
import { asRecord, isDateString, isPositiveId, requireId } from '../../utils/validation'

export function registerProjectEventHandlers(database: Database.Database): void {
  ipcMain.handle('events:list', (_event, projectId: unknown): ProjectEvent[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], ProjectEvent>(
        `SELECT id, project_id, title, description, event_date, event_time, event_type, created_at
         FROM project_events
         WHERE project_id = ?
         ORDER BY event_date, event_time, id
         LIMIT 2000`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('events:create', (_event, value: unknown): ProjectEvent => {
    if (!isProjectEventInput(value)) {
      throw new Error('Os dados do evento são inválidos.')
    }

    const input = validateProjectEventInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string, string, string, ProjectEventType]>(
        `INSERT INTO project_events
           (project_id, title, description, event_date, event_time, event_type)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.title,
        input.description,
        input.event_date,
        input.event_time,
        input.event_type
      )

    const eventId = Number(result.lastInsertRowid)
    if (!Number.isSafeInteger(eventId)) {
      throw new Error('Não foi possível identificar o evento criado.')
    }

    return getProjectEvent(database, input.project_id, eventId)
  })

  ipcMain.handle('events:update', (_event, value: unknown): ProjectEvent => {
    if (!isUpdateProjectEventInput(value)) {
      throw new Error('Os dados do evento são inválidos.')
    }

    const input = validateProjectEventInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[string, string, string, string, ProjectEventType, number, number]>(
        `UPDATE project_events
         SET title = ?, description = ?, event_date = ?, event_time = ?, event_type = ?
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.title,
        input.description,
        input.event_date,
        input.event_time,
        input.event_type,
        value.id,
        input.project_id
      )

    if (result.changes === 0) throw new Error('O evento não foi encontrado neste projeto.')
    return getProjectEvent(database, input.project_id, value.id)
  })

  ipcMain.handle('events:delete', (_event, value: unknown): void => {
    if (!isDeleteProjectEventInput(value)) {
      throw new Error('Os dados para excluir o evento são inválidos.')
    }

    const input = value
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, number]>('DELETE FROM project_events WHERE id = ? AND project_id = ?')
      .run(input.id, input.project_id)

    if (result.changes === 0) throw new Error('O evento não foi encontrado neste projeto.')
  })
}

function isProjectEventInput(value: unknown): value is ProjectEventInput {
  const input = asRecord(value)
  return (
    input !== null &&
    isPositiveId(input.project_id) &&
    typeof input.title === 'string' &&
    typeof input.description === 'string' &&
    isDateString(input.event_date) &&
    isValidEventTime(input.event_time) &&
    isProjectEventType(input.event_type)
  )
}

function isUpdateProjectEventInput(value: unknown): value is UpdateProjectEventInput {
  const input = asRecord(value)
  return input !== null && isPositiveId(input.id) && isProjectEventInput(value)
}

function isDeleteProjectEventInput(value: unknown): value is DeleteProjectEventInput {
  const input = asRecord(value)
  return input !== null && isPositiveId(input.id) && isPositiveId(input.project_id)
}

function validateProjectEventInput(input: ProjectEventInput): ProjectEventInput {
  const validatedInput = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim()
  }
  if (!validatedInput.title) throw new Error('Informe o título do evento.')
  if (validatedInput.title.length > 200) {
    throw new Error('O título do evento excede o limite de 200 caracteres.')
  }
  if (validatedInput.description.length > 2000) {
    throw new Error('A descrição do evento excede o limite de 2000 caracteres.')
  }
  return validatedInput
}

function isValidEventTime(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  return match !== null
}

function isProjectEventType(value: unknown): value is ProjectEventType {
  return value === 'reuniao' || value === 'prazo' || value === 'entrega'
}

function getProjectEvent(
  database: Database.Database,
  projectId: number,
  eventId: number
): ProjectEvent {
  const event = database
    .prepare<[number, number], ProjectEvent>(
      `SELECT id, project_id, title, description, event_date, event_time, event_type, created_at
       FROM project_events
       WHERE project_id = ? AND id = ?`
    )
    .get(projectId, eventId)
  if (!event) throw new Error('Não foi possível recuperar o evento criado.')
  return event
}
