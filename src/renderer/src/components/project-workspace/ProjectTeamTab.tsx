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
  DeleteCollaboratorTaskInput,
  DeleteDailyActivityInput,
  ProjectCollaborator,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput
} from '../../../../shared/project-workspace'
import { ConfirmDialog } from '../ConfirmDialog'

interface ProjectTeamTabProps {
  projectId: number
  team: ProjectCollaborator[]
  availableCollaborators: Collaborator[]
  activities: DailyActivity[]
  tasks: CollaboratorTask[]
  isSaving: boolean
  onAssign: (collaboratorId: number) => Promise<void>
  onCreateCollaborator: (input: CreateCollaboratorInput) => Promise<void>
  onUpdateCollaborator: (input: UpdateCollaboratorInput) => Promise<void>
  onCreateActivity: (input: DailyActivityInput) => Promise<void>
  onImportActivities: (input: DailyActivityImportInput) => Promise<DailyActivityImportResult>
  onUpdateActivity: (input: UpdateDailyActivityInput) => Promise<void>
  onDeleteActivity: (input: DeleteDailyActivityInput) => Promise<void>
  onCreateTask: (input: CollaboratorTaskInput) => Promise<void>
  onUpdateTask: (input: UpdateCollaboratorTaskInput) => Promise<void>
  onDeleteTask: (input: DeleteCollaboratorTaskInput) => Promise<void>
  onRemove: (collaboratorId: number) => Promise<void>
  initialCollaboratorId?: number | null
  highlightedTaskId?: number | null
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
  onUpdateCollaborator,
  onCreateActivity,
  onImportActivities,
  onUpdateActivity,
  onDeleteActivity,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onRemove,
  initialCollaboratorId = null,
  highlightedTaskId = null
}: ProjectTeamTabProps): React.JSX.Element {
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [collaboratorToEdit, setCollaboratorToEdit] = useState<ProjectCollaborator | null>(null)
  const [collaboratorToRemove, setCollaboratorToRemove] = useState<ProjectCollaborator | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)
  const [selectedCollaborator, setSelectedCollaborator] = useState<ProjectCollaborator | null>(
    () =>
      initialCollaboratorId === null
        ? null
        : (team.find((collaborator) => collaborator.id === initialCollaboratorId) ?? null)
  )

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

  async function handleConfirmRemove(): Promise<void> {
    if (!collaboratorToRemove) return
    setRemoveError(null)
    try {
      await onRemove(collaboratorToRemove.id)
      setCollaboratorToRemove(null)
    } catch (cause) {
      setRemoveError(getErrorMessage(cause, 'Não foi possível remover da equipe.'))
    }
  }

  function handleSaveCollaborator(
    input: CreateCollaboratorInput | UpdateCollaboratorInput
  ): Promise<void> {
    if ('id' in input) {
      return onUpdateCollaborator(input)
    }
    return onCreateCollaborator(input)
  }

  const removedCollaboratorTaskCount = collaboratorToRemove
    ? tasks.filter((task) => task.collaborator_id === collaboratorToRemove.id).length
    : 0
  const removedCollaboratorActivityCount = collaboratorToRemove
    ? activities.filter((activity) => activity.collaborator_id === collaboratorToRemove.id).length
    : 0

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
        onDeleteActivity={onDeleteActivity}
        onDeleteTask={onDeleteTask}
        highlightedTaskId={highlightedTaskId}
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
                        aria-label={`Abrir área de ${collaborator.name}`}
                      >
                        Abrir área
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={isSaving}
                        onClick={() => setCollaboratorToEdit(collaborator)}
                        aria-label={`Editar colaborador: ${collaborator.name}`}
                      >
                        Editar
                      </button>
                      <button
                        className="danger-button"
                        type="button"
                        disabled={isSaving}
                        onClick={() => {
                          setRemoveError(null)
                          setCollaboratorToRemove(collaborator)
                        }}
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
          onSave={handleSaveCollaborator}
        />
      )}

      {collaboratorToEdit && (
        <CollaboratorFormDialog
          key={collaboratorToEdit.id}
          collaborator={collaboratorToEdit}
          isSaving={isSaving}
          onClose={() => setCollaboratorToEdit(null)}
          onSave={handleSaveCollaborator}
        />
      )}

      {collaboratorToRemove && (
        <ConfirmDialog
          title="Remover da equipe"
          message={
            <>
              Remover <strong>{collaboratorToRemove.name}</strong> da equipe deste projeto?{' '}
              {removedCollaboratorActivityCount > 0 &&
                `As ${removedCollaboratorActivityCount} atividade(s) registrada(s) continuarão no diário do projeto. `}
              {removedCollaboratorTaskCount > 0 &&
                `As ${removedCollaboratorTaskCount} tarefa(s) atribuída(s) deixarão de aparecer na área do colaborador.`}
            </>
          }
          confirmLabel="Remover"
          busyLabel="Removendo..."
          isBusy={isSaving}
          error={removeError}
          onConfirm={handleConfirmRemove}
          onClose={() => {
            setCollaboratorToRemove(null)
            setRemoveError(null)
          }}
        />
      )}
    </section>
  )
}
