import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../shared/collaborator'
import { asRecord, isPositiveId } from '../utils/validation'

interface CollaboratorRow {
  id: number
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: number
}

export function registerCollaboratorsHandlers(database: Database.Database): void {
  ipcMain.handle('collaborators:list', (): Collaborator[] =>
    database
      .prepare<[], CollaboratorRow>(
        `SELECT id, name, email, role, default_hourly_rate, is_active
         FROM collaborators
         ORDER BY name COLLATE NOCASE ASC, id ASC
         LIMIT 1000`
      )
      .all()
      .map(toCollaborator)
  )

  ipcMain.handle('collaborators:create', (_event, input: unknown): Collaborator =>
    createCollaboratorRecord(database, input)
  )

  ipcMain.handle('collaborators:update', (_event, input: unknown): Collaborator => {
    if (!isUpdateCollaboratorInput(input)) {
      throw new Error('Os dados do colaborador são inválidos.')
    }

    const validatedInput = validateCollaboratorInput(input)
    const result = database
      .prepare<[string, string, string, number, number, number]>(
        `UPDATE collaborators
           SET name = ?, email = ?, role = ?, default_hourly_rate = ?, is_active = ?
           WHERE id = ?`
      )
      .run(
        validatedInput.name,
        validatedInput.email,
        validatedInput.role,
        validatedInput.default_hourly_rate,
        validatedInput.is_active ? 1 : 0,
        input.id
      )

    if (result.changes === 0) {
      throw new Error('O colaborador não foi encontrado.')
    }

    return getCollaborator(database, input.id)
  })
}

export function createCollaboratorRecord(
  database: Database.Database,
  input: unknown
): Collaborator {
  if (!isCreateCollaboratorInput(input)) {
    throw new Error('Os dados do colaborador são inválidos.')
  }

  const validatedInput = validateCollaboratorInput(input)
  const result = database
    .prepare<[string, string, string, number, number]>(
      `INSERT INTO collaborators (name, email, role, default_hourly_rate, is_active)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      validatedInput.name,
      validatedInput.email,
      validatedInput.role,
      validatedInput.default_hourly_rate,
      validatedInput.is_active ? 1 : 0
    )
  const collaboratorId = Number(result.lastInsertRowid)

  if (!Number.isSafeInteger(collaboratorId) || collaboratorId < 1) {
    throw new Error('Não foi possível identificar o colaborador criado.')
  }

  return getCollaborator(database, collaboratorId)
}

function isCreateCollaboratorInput(value: unknown): value is CreateCollaboratorInput {
  const input = asRecord(value)
  if (!input) return false

  return (
    typeof input.name === 'string' &&
    typeof input.email === 'string' &&
    typeof input.role === 'string' &&
    typeof input.default_hourly_rate === 'number' &&
    Number.isFinite(input.default_hourly_rate) &&
    input.default_hourly_rate >= 0 &&
    typeof input.is_active === 'boolean'
  )
}

function isUpdateCollaboratorInput(value: unknown): value is UpdateCollaboratorInput {
  const input = asRecord(value)
  if (!input) return false

  return isPositiveId(input.id) && isCreateCollaboratorInput(value)
}

function validateCollaboratorInput(input: CreateCollaboratorInput): CreateCollaboratorInput {
  const validatedInput = {
    ...input,
    name: input.name.trim(),
    email: input.email.trim(),
    role: input.role.trim()
  }

  if (!validatedInput.name) throw new Error('Informe o nome do colaborador.')
  if (!validatedInput.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(validatedInput.email)) {
    throw new Error('Informe um e-mail válido para o colaborador.')
  }
  if (!validatedInput.role) throw new Error('Informe a função do colaborador.')
  if (validatedInput.name.length > 200) {
    throw new Error('O nome do colaborador excede o limite de 200 caracteres.')
  }
  if (validatedInput.email.length > 254) {
    throw new Error('O e-mail do colaborador excede o limite de 254 caracteres.')
  }
  if (validatedInput.role.length > 100) {
    throw new Error('A função do colaborador excede o limite de 100 caracteres.')
  }
  if (validatedInput.default_hourly_rate > 100000) {
    throw new Error('O valor por hora excede o limite permitido.')
  }

  return validatedInput
}

function getCollaborator(database: Database.Database, collaboratorId: number): Collaborator {
  const collaborator = database
    .prepare<[number], CollaboratorRow>(
      `SELECT id, name, email, role, default_hourly_rate, is_active
       FROM collaborators
       WHERE id = ?`
    )
    .get(collaboratorId)

  if (!collaborator) {
    throw new Error('Não foi possível recuperar o colaborador.')
  }

  return toCollaborator(collaborator)
}

function toCollaborator(row: CollaboratorRow): Collaborator {
  return {
    ...row,
    is_active: row.is_active === 1
  }
}
