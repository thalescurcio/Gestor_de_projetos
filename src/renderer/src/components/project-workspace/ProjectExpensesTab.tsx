import { useState } from 'react'
import type {
  ProjectExpense,
  ProjectExpenseInput,
  UpdateProjectExpenseInput
} from '../../../../shared/project-workspace'

interface ProjectExpensesTabProps {
  expenses: ProjectExpense[]
  projectId: number
  isSaving: boolean
  initialExpenseDraft: ProjectExpenseInput | null
  onExpenseDraftDismiss: () => void
  onSave: (input: ProjectExpenseInput | UpdateProjectExpenseInput) => Promise<void>
}

type ExpenseType = ProjectExpenseInput['expense_type']

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

function getToday(): string {
  const today = new Date()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${today.getFullYear()}-${month}-${day}`
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export function ProjectExpensesTab({
  expenses,
  projectId,
  isSaving,
  initialExpenseDraft,
  onExpenseDraftDismiss,
  onSave
}: ProjectExpensesTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(initialExpenseDraft !== null)
  const [isQuotationDraft, setIsQuotationDraft] = useState(initialExpenseDraft !== null)
  const [editingExpense, setEditingExpense] = useState<ProjectExpense | null>(null)
  const [expenseDate, setExpenseDate] = useState(initialExpenseDraft?.expense_date ?? getToday())
  const [expenseType, setExpenseType] = useState<ExpenseType>(
    initialExpenseDraft?.expense_type ?? 'supply'
  )
  const [description, setDescription] = useState(initialExpenseDraft?.description ?? '')
  const [justification, setJustification] = useState(initialExpenseDraft?.justification ?? '')
  const [amount, setAmount] = useState(
    initialExpenseDraft ? initialExpenseDraft.amount.toFixed(2) : ''
  )
  const [thirdPartyName, setThirdPartyName] = useState('')
  const [error, setError] = useState<string | null>(null)

  function resetForm(): void {
    setIsFormOpen(false)
    setEditingExpense(null)
    setExpenseDate(getToday())
    setExpenseType('supply')
    setDescription('')
    setJustification('')
    setAmount('')
    setThirdPartyName('')
    setError(null)
    setIsQuotationDraft(false)
    onExpenseDraftDismiss()
  }

  function openCreateForm(): void {
    resetForm()
    setIsFormOpen(true)
  }

  function openEditForm(expense: ProjectExpense): void {
    setEditingExpense(expense)
    setIsQuotationDraft(false)
    onExpenseDraftDismiss()
    setExpenseDate(expense.expense_date)
    setExpenseType(expense.expense_type)
    setDescription(expense.description)
    setJustification(expense.justification)
    setAmount(expense.amount.toString())
    setThirdPartyName(expense.third_party_name ?? '')
    setError(null)
    setIsFormOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)
    const parsedAmount = Number(amount)

    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Informe um valor igual ou maior que zero.')
      return
    }

    try {
      const input = {
        project_id: projectId,
        expense_date: expenseDate,
        expense_type: expenseType,
        description: description.trim(),
        justification: justification.trim(),
        amount: parsedAmount,
        third_party_name: expenseType === 'third_party' ? thirdPartyName.trim() || null : null
      }
      await onSave(editingExpense ? { ...input, id: editingExpense.id } : input)
      resetForm()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar a despesa. Tente novamente.'
      )
    }
  }

  return (
    <section className="projects-panel" aria-labelledby="expenses-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="expenses-heading">Gastos do projeto</h3>
          <p>Registre insumos e serviços de trabalhadores terceiros.</p>
        </div>
        {!isFormOpen && (
          <button className="primary-button" type="button" onClick={openCreateForm}>
            Nova despesa
          </button>
        )}
      </div>

      {isFormOpen && (
        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>
            {editingExpense
              ? 'Editar despesa'
              : isQuotationDraft
                ? 'Revisar cotação para despesas'
                : 'Registrar despesa'}
          </h4>
          {isQuotationDraft && (
            <p className="quotation-draft-notice" role="status">
              Cotação pré-preenchida. Revise os dados; ela só será registrada em Despesas quando
              você salvar este formulário.
            </p>
          )}
          <div className="workspace-form-grid workspace-form-grid-three">
            <div className="form-field">
              <label htmlFor="expense-date">Data</label>
              <input
                id="expense-date"
                type="date"
                value={expenseDate}
                onChange={(event) => setExpenseDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="expense-type">Tipo de gasto</label>
              <select
                id="expense-type"
                value={expenseType}
                onChange={(event) =>
                  setExpenseType(event.target.value === 'third_party' ? 'third_party' : 'supply')
                }
                disabled={isSaving}
              >
                <option value="supply">Insumo</option>
                <option value="third_party">Trabalhador terceiro</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="expense-amount">Valor (R$)</label>
              <input
                id="expense-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
          </div>
          {expenseType === 'third_party' && (
            <div className="form-field">
              <label htmlFor="expense-third-party">Nome do terceiro</label>
              <input
                id="expense-third-party"
                type="text"
                value={thirdPartyName}
                onChange={(event) => setThirdPartyName(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="expense-description">Descrição</label>
            <input
              id="expense-description"
              type="text"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="expense-justification">Função ou justificativa no projeto</label>
            <textarea
              id="expense-justification"
              rows={3}
              value={justification}
              onChange={(event) => setJustification(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="workspace-form-actions">
            <button
              className="secondary-button"
              type="button"
              onClick={resetForm}
              disabled={isSaving}
            >
              Cancelar
            </button>
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar despesa'}
            </button>
          </div>
        </form>
      )}

      {expenses.length === 0 ? (
        <p className="notice empty-notice">Nenhuma despesa registrada para este projeto.</p>
      ) : (
        <div className="table-wrapper">
          <table className="workspace-table expenses-table">
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Tipo</th>
                <th scope="col">Descrição</th>
                <th scope="col">Função ou justificativa</th>
                <th scope="col">Valor</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => (
                <tr key={expense.id}>
                  <td>
                    <time dateTime={expense.expense_date}>{formatDate(expense.expense_date)}</time>
                  </td>
                  <td>
                    {expense.expense_type === 'supply' ? 'Insumo' : 'Terceiro'}
                    {expense.third_party_name && (
                      <span className="collaborator-email">{expense.third_party_name}</span>
                    )}
                  </td>
                  <td>{expense.description}</td>
                  <td>{expense.justification}</td>
                  <td>{currencyFormatter.format(expense.amount)}</td>
                  <td>
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => openEditForm(expense)}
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
  )
}
