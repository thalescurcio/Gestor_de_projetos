import { useProjects } from './hooks/useProjects'

function App(): React.JSX.Element {
  const { projects, isLoading, error } = useProjects()

  return (
    <main className="projects-page">
      <header className="page-header">
        <div>
          <p className="page-eyebrow">Gestão de projetos</p>
          <h1>Projetos</h1>
          <p className="page-description">Acompanhe os projetos cadastrados.</p>
        </div>
        <span className="project-count" aria-label={`${projects.length} projetos`}>
          {projects.length}
        </span>
      </header>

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
                </tr>
              </thead>
              <tbody>
                {projects.map((project) => (
                  <tr key={project.id}>
                    <th scope="row">{project.name}</th>
                    <td>{project.description || '—'}</td>
                    <td>
                      <span className="status-value">{project.status}</span>
                    </td>
                    <td>{project.created_at}</td>
                    <td>{project.updated_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  )
}

export default App
