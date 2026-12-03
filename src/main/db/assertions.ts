import type Database from 'better-sqlite3'

export function assertProjectExists(database: Database.Database, projectId: number): void {
  const project = database
    .prepare<[number], { id: number }>('SELECT id FROM projects WHERE id = ?')
    .get(projectId)

  if (!project) {
    throw new Error('O projeto não foi encontrado.')
  }
}

export function assertCollaboratorExists(
  database: Database.Database,
  collaboratorId: number
): void {
  const collaborator = database
    .prepare<[number], { id: number }>('SELECT id FROM collaborators WHERE id = ?')
    .get(collaboratorId)

  if (!collaborator) {
    throw new Error('O colaborador não foi encontrado.')
  }
}

export function assertCollaboratorAssigned(
  database: Database.Database,
  projectId: number,
  collaboratorId: number | null,
  errorMessage = 'Associe o colaborador ao projeto antes de registrar atividades ou documentos.'
): void {
  if (collaboratorId === null) return

  const assignment = database
    .prepare<[number, number], { collaborator_id: number }>(
      `SELECT collaborator_id FROM project_collaborators
       WHERE project_id = ? AND collaborator_id = ?`
    )
    .get(projectId, collaboratorId)

  if (!assignment) {
    throw new Error(errorMessage)
  }
}
