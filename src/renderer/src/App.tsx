import { useMemo, useState } from 'react'
import {
  ProjectWorkspace,
  type ProjectWorkspaceTab,
  type WorkspaceDeepLink
} from './components/ProjectWorkspace'
import { ProjectFormDialog } from './components/ProjectFormDialog'
import { DeleteProjectDialog } from './components/DeleteProjectDialog'
import { ConfirmDialog } from './components/ConfirmDialog'
import { GlobalSearch, type GlobalSearchNavigation } from './components/GlobalSearch'
import { ApiSettingsDialog } from './components/ApiSettingsDialog'
import { useProjects } from './hooks/useProjects'
import { formatProjectStatus, formatTimestampBR, getTodayIsoDate } from './utils/formatters'
import { FilterBar } from './components/FilterBar'
import { isIsoDateInPeriod, matchesSearchTerm, type PeriodPreset } from './utils/period-filter'
import type { Project } from '../../shared/project'

function App(): React.JSX.Element {
  const {
    projects,
    isLoading,
    isSaving,
    error,
    reloadProjects,
    createProject,
    updateProject,
    deleteProject
  } = useProjects()
  const [isBackingUp, setIsBackingUp] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isRestoringBackup, setIsRestoringBackup] = useState(false)
  const [isRestoreConfirmOpen, setIsRestoreConfirmOpen] = useState(false)
  const [deletingProjectId, setDeletingProjectId] = useState<number | null>(null)
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [backupMessage, setBackupMessage] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<ProjectWorkspaceTab>('dashboard')
  const [projectSearch, setProjectSearch] = useState('')
  const [projectStatusFilter, setProjectStatusFilter] = useState<'all' | string>('all')
  const [projectPeriodPreset, setProjectPeriodPreset] = useState<PeriodPreset>('all')
  const [projectFilterStartDate, setProjectFilterStartDate] = useState('')
  const [projectFilterEndDate, setProjectFilterEndDate] = useState('')

  const filteredProjects = useMemo(() => {
    const today = getTodayIsoDate()
    return projects.filter(
      (project) =>
        (projectStatusFilter === 'all' ||
          formatProjectStatus(project.status) === projectStatusFilter) &&
        isIsoDateInPeriod(
          project.created_at.slice(0, 10),
          projectPeriodPreset,
          today,
          projectFilterStartDate,
          projectFilterEndDate
        ) &&
        matchesSearchTerm(projectSearch, project.name, project.description)
    )
  }, [
    projects,
    projectStatusFilter,
    projectPeriodPreset,
    projectFilterStartDate,
    projectFilterEndDate,
    projectSearch
  ])

  const hasActiveProjectFilters =
    projectStatusFilter !== 'all' || projectPeriodPreset !== 'all' || projectSearch.trim() !== ''

  function clearProjectFilters(): void {
    setProjectSearch('')
    setProjectStatusFilter('all')
    setProjectPeriodPreset('all')
    setProjectFilterStartDate('')
    setProjectFilterEndDate('')
  }

  function closeForm(): void {
    setIsFormOpen(false)
    setProjectToEdit(null)
  }

  async function handleBackup(): Promise<void> {
    setIsBackingUp(true)
    setBackupMessage(null)
    try {
      const saved = await window.api.backupDatabase()
      if (saved) {
        setBackupMessage({
          type: 'success',
          text: 'Backup completo (arquivo ZIP) gerado com sucesso!'
        })
      }
    } catch (backupError) {
      const message =
        backupError instanceof Error ? backupError.message : 'Ocorreu um erro inesperado.'
      setBackupMessage({ type: 'error', text: `Não foi possível salvar o backup: ${message}` })
    } finally {
      setIsBackingUp(false)
    }
  }

  const [deepLink, setDeepLink] = useState<WorkspaceDeepLink | null>(null)

  function openProjectWorkspace(project: Project, tab: ProjectWorkspaceTab): void {
    setSelectedProject(project)
    setActiveWorkspaceTab(tab)
    setDeepLink(null)
  }

  function handleGlobalSearchNavigate(navigation: GlobalSearchNavigation): void {
    setSelectedProject(navigation.project)
    setActiveWorkspaceTab(navigation.tab)
    setDeepLink({
      kind: navigation.kind,
      itemId: navigation.highlightId,
      collaboratorId: navigation.collaboratorId,
      eventDate: navigation.eventDate
    })
  }

  async function handleRestoreBackup(): Promise<void> {
    setIsRestoreConfirmOpen(false)

    setBackupMessage(null)
    setIsRestoringBackup(true)
    try {
      // Cancelling the file picker resolves to false (no error); a successful
      // restore relaunches the app, so resetting here only affects cancellation.
      await window.api.restoreDatabase()
    } catch (restoreError) {
      setBackupMessage({
        type: 'error',
        text: `Não foi possível restaurar o backup: ${restoreError instanceof Error ? restoreError.message : 'erro desconhecido'}`
      })
    } finally {
      setIsRestoringBackup(false)
    }
  }

  function openDeleteProjectDialog(project: Project): void {
    setDeleteError(null)
    setProjectToDelete(project)
  }

  async function handleConfirmDeleteProject(): Promise<void> {
    if (!projectToDelete) return

    setDeleteError(null)
    setDeletingProjectId(projectToDelete.id)
    try {
      await deleteProject(projectToDelete.id)
      setProjectToDelete(null)
    } catch (deleteErrorCause) {
      setDeleteError(
        deleteErrorCause instanceof Error
          ? deleteErrorCause.message
          : 'Não foi possível excluir o projeto.'
      )
    } finally {
      setDeletingProjectId(null)
    }
  }

  return (
    <main className={selectedProject ? 'projects-page projects-page-workspace' : 'projects-page'}>
      <GlobalSearch onNavigate={handleGlobalSearchNavigate} />
      {selectedProject ? (
        <ProjectWorkspace
          key={selectedProject.id}
          project={selectedProject}
          activeTab={activeWorkspaceTab}
          deepLink={deepLink}
          onTabChange={setActiveWorkspaceTab}
          onBack={() => setSelectedProject(null)}
        />
      ) : (
        <>
          <header className="page-header">
            <div>
              <p className="page-eyebrow">Gestão de projetos</p>
              <h1>Projetos</h1>
              <p className="page-description">Acompanhe os projetos cadastrados.</p>
            </div>
            <div className="page-header-actions">
              <button
                className="secondary-button"
                type="button"
                disabled={isBackingUp || isRestoringBackup}
                onClick={() => setIsSettingsOpen(true)}
              >
                Configurações
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={isBackingUp || isRestoringBackup}
                onClick={() => void handleBackup()}
              >
                {isBackingUp ? 'Salvando...' : 'Fazer Backup'}
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={isBackingUp || isRestoringBackup}
                onClick={() => setIsRestoreConfirmOpen(true)}
              >
                {isRestoringBackup ? 'Restaurando...' : 'Restaurar backup'}
              </button>
              <span className="project-count" aria-label={`${projects.length} projetos`}>
                {projects.length}
              </span>
              <button
                className="primary-button"
                type="button"
                onClick={() => {
                  setProjectToEdit(null)
                  setIsFormOpen(true)
                }}
              >
                Novo Projeto
              </button>
            </div>
          </header>

          {backupMessage && (
            <p
              className={`notice${backupMessage.type === 'error' ? ' error-notice' : ''}`}
              role={backupMessage.type === 'error' ? 'alert' : 'status'}
            >
              {backupMessage.text}
            </p>
          )}

          {deleteError && (
            <p className="notice error-notice" role="alert">
              {deleteError}
            </p>
          )}

          <section className="projects-panel" aria-labelledby="projects-heading">
            <div className="panel-heading">
              <h2 id="projects-heading">Todos os projetos</h2>
            </div>

            {projects.length > 0 && !isLoading && !error && (
              <>
                <FilterBar
                  idPrefix="project-filter"
                  periodPreset={projectPeriodPreset}
                  onPeriodPresetChange={setProjectPeriodPreset}
                  customStartDate={projectFilterStartDate}
                  customEndDate={projectFilterEndDate}
                  onCustomStartDateChange={setProjectFilterStartDate}
                  onCustomEndDateChange={setProjectFilterEndDate}
                  search={projectSearch}
                  onSearchChange={setProjectSearch}
                  searchLabel="Buscar projeto"
                  searchPlaceholder="Nome ou descrição"
                  onClearFilters={hasActiveProjectFilters ? clearProjectFilters : undefined}
                >
                  <div className="form-field">
                    <label htmlFor="project-filter-status">Status</label>
                    <select
                      id="project-filter-status"
                      value={projectStatusFilter}
                      onChange={(event) => setProjectStatusFilter(event.target.value)}
                    >
                      <option value="all">Todos os status</option>
                      <option value="Ativo">Ativo</option>
                      <option value="Pausado">Pausado</option>
                      <option value="Concluído">Concluído</option>
                    </select>
                  </div>
                </FilterBar>
                {filteredProjects.length > 0 && hasActiveProjectFilters && (
                  <p className="filter-summary" role="status">
                    {filteredProjects.length}{' '}
                    {filteredProjects.length === 1 ? 'projeto' : 'projetos'} no filtro atual
                  </p>
                )}
              </>
            )}

            {isLoading ? (
              <p className="notice" role="status">
                Carregando projetos...
              </p>
            ) : error ? (
              <>
                <p className="notice error-notice" role="alert">
                  Não foi possível carregar os projetos: {error}
                </p>
                <div className="workspace-form-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={reloadProjects}
                    disabled={isLoading}
                  >
                    Tentar novamente
                  </button>
                </div>
              </>
            ) : projects.length === 0 ? (
              <p className="notice empty-notice">Nenhum projeto cadastrado</p>
            ) : filteredProjects.length === 0 ? (
              <p className="notice empty-notice">Nenhum projeto encontrado neste filtro.</p>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Nome</th>
                      <th scope="col">Descrição</th>
                      <th scope="col">Status</th>
                      <th scope="col">Criado em</th>
                      <th scope="col" className="projects-updated-column">
                        Atualizado em
                      </th>
                      <th scope="col">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProjects.map((project) => (
                      <tr key={project.id}>
                        <th scope="row">{project.name}</th>
                        <td>{project.description || '—'}</td>
                        <td>
                          <span className="status-value">
                            {formatProjectStatus(project.status)}
                          </span>
                        </td>
                        <td>{formatTimestampBR(project.created_at)}</td>
                        <td className="projects-updated-column">
                          {formatTimestampBR(project.updated_at)}
                        </td>
                        <td>
                          <div className="table-actions">
                            <button
                              className="primary-button"
                              type="button"
                              aria-label={`Abrir projeto: ${project.name}`}
                              onClick={() => openProjectWorkspace(project, 'dashboard')}
                            >
                              Abrir
                            </button>
                            <button
                              className="secondary-button"
                              type="button"
                              aria-label={`Editar projeto: ${project.name}`}
                              onClick={() => {
                                setProjectToEdit(project)
                                setIsFormOpen(true)
                              }}
                              disabled={deletingProjectId === project.id}
                            >
                              Editar
                            </button>
                            <button
                              className="danger-button"
                              type="button"
                              aria-label={`Excluir projeto: ${project.name}`}
                              onClick={() => openDeleteProjectDialog(project)}
                              disabled={deletingProjectId === project.id}
                            >
                              {deletingProjectId === project.id
                                ? 'Excluindo...'
                                : 'Excluir Projeto'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {isFormOpen && (
              <ProjectFormDialog
                isSaving={isSaving}
                project={projectToEdit ?? undefined}
                onClose={closeForm}
                onSave={(input) => ('id' in input ? updateProject(input) : createProject(input))}
              />
            )}

            {projectToDelete && (
              <DeleteProjectDialog
                project={projectToDelete}
                isDeleting={deletingProjectId === projectToDelete.id}
                error={deleteError}
                onConfirm={handleConfirmDeleteProject}
                onClose={() => setProjectToDelete(null)}
              />
            )}

            {isSettingsOpen && <ApiSettingsDialog onClose={() => setIsSettingsOpen(false)} />}

            {isRestoreConfirmOpen && (
              <ConfirmDialog
                title="Restaurar backup"
                message="Restaurar um backup substituirá todos os dados atuais pelos do arquivo selecionado e o aplicativo será reiniciado. Uma cópia de segurança dos dados atuais será mantida."
                confirmLabel="Continuar"
                busyLabel="Restaurando..."
                isBusy={isRestoringBackup}
                error={null}
                onConfirm={handleRestoreBackup}
                onClose={() => setIsRestoreConfirmOpen(false)}
              />
            )}
          </section>
        </>
      )}
    </main>
  )
}

export default App
