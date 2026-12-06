import { useState } from 'react'
import { CollaboratorsPage } from './components/CollaboratorsPage'
import { ProjectWorkspace, type ProjectWorkspaceTab } from './components/ProjectWorkspace'
import { ProjectFormDialog } from './components/ProjectFormDialog'
import { GlobalSearch } from './components/GlobalSearch'
import { useProjects } from './hooks/useProjects'
import { formatProjectStatus, formatTimestampBR } from './utils/formatters'
import type { Project } from '../../shared/project'

type AppSection = 'projects' | 'collaborators'

function App(): React.JSX.Element {
  const { projects, isLoading, isSaving, error, createProject, updateProject } = useProjects()
  const [activeSection, setActiveSection] = useState<AppSection>('projects')
  const [isBackingUp, setIsBackingUp] = useState(false)
  const [backupMessage, setBackupMessage] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)
  const [projectToEdit, setProjectToEdit] = useState<Project | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<ProjectWorkspaceTab>('dashboard')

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
        setBackupMessage({ type: 'success', text: 'Backup salvo com sucesso!' })
      }
    } catch (backupError) {
      const message =
        backupError instanceof Error ? backupError.message : 'Ocorreu um erro inesperado.'
      setBackupMessage({ type: 'error', text: `Não foi possível salvar o backup: ${message}` })
    } finally {
      setIsBackingUp(false)
    }
  }

  function openProjectWorkspace(project: Project, tab: ProjectWorkspaceTab): void {
    setSelectedProject(project)
    setActiveWorkspaceTab(tab)
  }

  return (
    <main className="projects-page">
      <GlobalSearch onNavigate={openProjectWorkspace} />
      {selectedProject ? (
        <ProjectWorkspace
          key={selectedProject.id}
          project={selectedProject}
          activeTab={activeWorkspaceTab}
          onTabChange={setActiveWorkspaceTab}
          onBack={() => setSelectedProject(null)}
        />
      ) : (
        <>
          <header className="page-header">
            <div>
              <p className="page-eyebrow">Gestão de projetos</p>
              <h1>{activeSection === 'projects' ? 'Projetos' : 'Colaboradores'}</h1>
              <p className="page-description">
                {activeSection === 'projects'
                  ? 'Acompanhe os projetos cadastrados.'
                  : 'Gerencie os colaboradores disponíveis para os projetos.'}
              </p>
            </div>
            <div className="page-header-actions">
              <button
                className="secondary-button"
                type="button"
                disabled={isBackingUp}
                onClick={() => void handleBackup()}
              >
                {isBackingUp ? 'Salvando...' : 'Fazer Backup'}
              </button>
              {activeSection === 'projects' && (
                <span className="project-count" aria-label={`${projects.length} projetos`}>
                  {projects.length}
                </span>
              )}
              {activeSection === 'projects' && (
                <button
                  className="primary-button new-project-button"
                  type="button"
                  onClick={() => {
                    setProjectToEdit(null)
                    setIsFormOpen(true)
                  }}
                >
                  Novo Projeto
                </button>
              )}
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

          <nav className="workspace-tabs app-tabs" aria-label="Seções principais">
            <button
              type="button"
              aria-pressed={activeSection === 'projects'}
              onClick={() => setActiveSection('projects')}
            >
              Projetos
            </button>
            <button
              type="button"
              aria-pressed={activeSection === 'collaborators'}
              onClick={() => setActiveSection('collaborators')}
            >
              Colaboradores
            </button>
          </nav>

          {activeSection === 'collaborators' ? (
            <CollaboratorsPage />
          ) : (
            <section className="projects-panel" aria-labelledby="projects-heading">
              <div className="panel-heading">
                <h2 id="projects-heading">Todos os projetos</h2>
              </div>

              {isLoading ? (
                <p className="notice" role="status">
                  Carregando projetos...
                </p>
              ) : error ? (
                <p className="notice error-notice" role="alert">
                  Não foi possível carregar os projetos: {error}
                </p>
              ) : projects.length === 0 ? (
                <p className="notice empty-notice">Nenhum projeto cadastrado</p>
              ) : (
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Nome</th>
                        <th scope="col">Descrição</th>
                        <th scope="col">Status</th>
                        <th scope="col">Criado em</th>
                        <th scope="col">Atualizado em</th>
                        <th scope="col">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {projects.map((project) => (
                        <tr key={project.id}>
                          <th scope="row">{project.name}</th>
                          <td>{project.description || '—'}</td>
                          <td>
                            <span className="status-value">
                              {formatProjectStatus(project.status)}
                            </span>
                          </td>
                          <td>{formatTimestampBR(project.created_at)}</td>
                          <td>{formatTimestampBR(project.updated_at)}</td>
                          <td>
                            <div className="table-actions">
                              <button
                                className="primary-button"
                                type="button"
                                onClick={() => openProjectWorkspace(project, 'dashboard')}
                              >
                                Abrir
                              </button>
                              <button
                                className="secondary-button"
                                type="button"
                                onClick={() => {
                                  setProjectToEdit(project)
                                  setIsFormOpen(true)
                                }}
                              >
                                Editar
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
            </section>
          )}
        </>
      )}
    </main>
  )
}

export default App
