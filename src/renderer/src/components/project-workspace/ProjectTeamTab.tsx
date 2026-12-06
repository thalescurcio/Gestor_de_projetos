import { useState } from 'react'
import { formatCurrencyBRL, getErrorMessage } from '../../utils/formatters'
import { CollaboratorFormDialog } from '../CollaboratorFormDialog'
import { CollaboratorProjectArea } from './CollaboratorProjectArea'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../../shared/collaborator'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  DailyActivity,
  DailyActivityImportInput,
  DailyActivityImportResult,
  DailyActivityInput,
  ProjectCollaborator,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput
} from '../../../../shared/project-workspace'

interface ProjectTeamTabProps {
  projectId: number
  team: ProjectCollaborator[]
  availableCollaborators: Collaborator[]
  activities: DailyActivity[]
  tasks: CollaboratorTask[]
  isSaving: boolean
  onAssign: (collaboratorId: number) => Promise<void>
  onCreateCollaborator: (input: CreateCollaboratorInput) => Promise<void>
  onCreateActivity: (input: DailyActivityInput) => Promise<void>
  onImportActivities: (input: DailyActivityImportInput) => Promise<DailyActivityImportResult>
  onUpdateActivity: (input: UpdateDailyActivityInput) => Promise<void>
  onCreateTask: (input: CollaboratorTaskInput) => Promise<void>
  onUpdateTask: (input: UpdateCollaboratorTaskInput) => Promise<void>
  onRemove: (collaboratorId: number) => Promise<void>
}

export function ProjectTeamTab({
  projectId,
  team,
  availableCollaborators,
  activities,
  tasks,
  isSaving,
  onAssign,
  onCreateCollaborator,
  onCreateActivity,
  onImportActivities,
  onUpdateActivity,
  onCreateTask,
  onUpdateTask,
  onRemove
}: ProjectTeamTabProps): React.JSX.Element {
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [selectedCollaborator, setSelectedCollaborator] = useState<ProjectCollaborator | null>(null)

  async function handleAssign(): Promise<void> {
    if (selectedCollaboratorId === null) return
    setError(null)
    try {
      await onAssign(selectedCollaboratorId)
      setSelectedCollaboratorId(null)
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível adicionar à equipe.'))
    }
  }

  async function handleRemove(collaboratorId: number): Promise<void> {
    setError(null)
    try {
      await onRemove(collaboratorId)
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível remover da equipe.'))
    }
  }

  function handleCreateCollaborator(
    input: CreateCollaboratorInput | UpdateCollaboratorInput
  ): Promise<void> {
    if ('id' in input) {
      return Promise.reject(new Error('Não é possível editar o cadastro neste formulário.'))
    }
    return onCreateCollaborator(input)
  }

  if (selectedCollaborator) {
    return (
      <CollaboratorProjectArea
        key={selectedCollaborator.id}
        projectId={projectId}
        collaborator={selectedCollaborator}
        activities={activities}
        tasks={tasks}
        isSaving={isSaving}
        onSaveActivity={(input) =>
          'id' in input ? onUpdateActivity(input) : onCreateActivity(input)
        }
        onImportActivities={onImportActivities}
        onSaveTask={(input) => ('id' in input ? onUpdateTask(input) : onCreateTask(input))}
        onBack={() => setSelectedCollaborator(null)}
      />
    )
  }

  return (
    <section className="projects-panel" aria-labelledby="team-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="team-heading">Equipe do projeto</h3>
          <p>Cadastre colaboradores neste projeto ou associe alguém já cadastrado.</p>
        </div>
        <div className="team-controls">
          <button
            className="primary-button"
            type="button"
            onClick={() => setIsCreateDialogOpen(true)}
          >
            Novo colaborador
          </button>
          {availableCollaborators.length > 0 ? (
            <div className="inline-assignment">
              <label className="visually-hidden" htmlFor="team-collaborator">
                Colaborador para adicionar
              </label>
              <select
                id="team-collaborator"
                value={selectedCollaboratorId ?? ''}
                onChange={(event) =>
                  setSelectedCollaboratorId(
                    event.target.value === '' ? null : Number(event.target.value)
                  )
                }
                disabled={isSaving}
              >
                <option value="">Selecione um colaborador</option>
                {availableCollaborators.map((collaborator) => (
                  <option key={collaborator.id} value={collaborator.id}>
                    {collaborator.name} — {collaborator.role}
                  </option>
                ))}
              </select>
              <button
                className="secondary-button"
                type="button"
                disabled={isSaving || selectedCollaboratorId === null}
                onClick={handleAssign}
              >
                {isSaving ? 'Adicionando...' : 'Adicionar'}
              </button>
            </div>
          ) : team.length > 0 ? (
            <p className="helper-text">
              Todos os colaboradores ativos já estão associados a este projeto.
            </p>
          ) : null}
        </div>
      </div>

      {error && (
        <p className="notice error-notice" role="alert">
          {error}
        </p>
      )}

      {team.length === 0 ? (
        <p className="notice empty-notice">Nenhum colaborador associado a este projeto.</p>
      ) : (
        <div className="table-wrapper">
          <table className="workspace-table">
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Função</th>
                <th scope="col">Valor/Hora padrão</th>
                <th scope="col">Status</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {team.map((collaborator) => (
                <tr key={collaborator.id}>
                  <th scope="row">
                    <span>{collaborator.name}</span>
                    <span className="collaborator-email">{collaborator.email}</span>
                  </th>
                  <td>{collaborator.role}</td>
                  <td>{formatCurrencyBRL(collaborator.default_hourly_rate)}</td>
                  <td>
                    <span
                      className={`status-value ${collaborator.is_active ? 'is-active' : 'is-inactive'}`}
                    >
                      {collaborator.is_active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td>
                    <div className="table-actions">
                      <button
                        className="primary-button"
                        type="button"
                        onClick={() => setSelectedCollaborator(collaborator)}
                      >
                        Abrir área
                      </button>
                      <button
                        className="danger-button"
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleRemove(collaborator.id)}
                      >
                        Remover
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {isCreateDialogOpen && (
        <CollaboratorFormDialog
          isSaving={isSaving}
          onClose={() => setIsCreateDialogOpen(false)}
          onSave={handleCreateCollaborator}
        />
      )}
    </section>
  )
}
