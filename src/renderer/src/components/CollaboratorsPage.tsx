import { useState } from 'react'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../shared/collaborator'
import { useCollaborators } from '../hooks/useCollaborators'
import { CollaboratorFormDialog } from './CollaboratorFormDialog'

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

export function CollaboratorsPage(): React.JSX.Element {
  const { collaborators, isLoading, isSaving, error, createCollaborator, updateCollaborator } =
    useCollaborators()
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [collaboratorToEdit, setCollaboratorToEdit] = useState<Collaborator | null>(null)

  function closeForm(): void {
    setIsFormOpen(false)
    setCollaboratorToEdit(null)
  }

  function saveCollaborator(
    input: CreateCollaboratorInput | UpdateCollaboratorInput
  ): Promise<void> {
    return 'id' in input ? updateCollaborator(input) : createCollaborator(input)
  }

  return (
    <>
      <section className="projects-panel" aria-labelledby="collaborators-heading">
        <div className="panel-heading collaborators-panel-heading">
          <div>
            <h2 id="collaborators-heading">Todos os colaboradores</h2>
            <p>Gerencie as pessoas que participam dos projetos.</p>
          </div>
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              setCollaboratorToEdit(null)
              setIsFormOpen(true)
            }}
          >
            Novo Colaborador
          </button>
        </div>

        {isLoading ? (
          <p className="notice" role="status">
            Carregando colaboradores...
          </p>
        ) : error ? (
          <p className="notice error-notice" role="alert">
            Não foi possível carregar os colaboradores: {error}
          </p>
        ) : collaborators.length === 0 ? (
          <p className="notice empty-notice">Nenhum colaborador cadastrado</p>
        ) : (
          <div className="table-wrapper">
            <table className="collaborators-table">
              <thead>
                <tr>
                  <th scope="col">Nome</th>
                  <th scope="col">Função</th>
                  <th scope="col">Valor/Hora</th>
                  <th scope="col">Status</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {collaborators.map((collaborator) => (
                  <tr key={collaborator.id}>
                    <th scope="row">
                      <span>{collaborator.name}</span>
                      <span className="collaborator-email">{collaborator.email}</span>
                    </th>
                    <td>{collaborator.role}</td>
                    <td>{currencyFormatter.format(collaborator.default_hourly_rate)}</td>
                    <td>
                      <span
                        className={`status-value ${collaborator.is_active ? 'is-active' : 'is-inactive'}`}
                      >
                        {collaborator.is_active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => {
                          setCollaboratorToEdit(collaborator)
                          setIsFormOpen(true)
                        }}
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isFormOpen && (
        <CollaboratorFormDialog
          collaborator={collaboratorToEdit ?? undefined}
          isSaving={isSaving}
          onClose={closeForm}
          onSave={saveCollaborator}
        />
      )}
    </>
  )
}
