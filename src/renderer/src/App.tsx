import { useState } from 'react'
import { CollaboratorsPage } from './components/CollaboratorsPage'
import { ProjectWorkspace } from './components/ProjectWorkspace'
import { ProjectFormDialog } from './components/ProjectFormDialog'
import { useProjects } from './hooks/useProjects'
import { formatProjectStatus, formatTimestampBR } from './utils/formatters'
import type { Project } from '../../shared/project'

type AppSection = 'projects' | 'collaborators'

function App(): React.JSX.Element {
  const { projects, isLoading, isSaving, error, createProject, updateProject } = useProjects()
  const [activeSection, setActiveSection] = useState<AppSection>('projects')
  const [projectToEdit, setProjectToEdit] = useState<(typeof projects)[number] | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)

  function closeForm(): void {
    setIsFormOpen(false)
    setProjectToEdit(null)
  }

  return (
    <main className="projects-page">
      {selectedProject ? (
        <ProjectWorkspace
          key={selectedProject.id}
          project={selectedProject}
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
            {activeSection === 'projects' && (
              <div className="page-header-actions">
                <span className="project-count" aria-label={`${projects.length} projetos`}>
                  {projects.length}
                </span>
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
              </div>
            )}
          </header>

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
                                className="secondary-button"
                                type="button"
                                onClick={() => setSelectedProject(project)}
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
