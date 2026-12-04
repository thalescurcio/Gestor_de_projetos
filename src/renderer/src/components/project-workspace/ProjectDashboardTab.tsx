import { useState } from 'react'
import type {
  DailyActivity,
  ProjectCollaborator,
  ProjectExpense
} from '../../../../shared/project-workspace'
import type { GenerateProjectReportInput } from '../../../../shared/project-report'
import { useProjectDashboard } from '../../hooks/useProjectDashboard'
import { formatCurrencyBRL, formatHoursWorked, getErrorMessage } from '../../utils/formatters'

interface ProjectDashboardTabProps {
  projectName: string
  expenses: ProjectExpense[]
  activities: DailyActivity[]
  team: ProjectCollaborator[]
}

export function ProjectDashboardTab({
  projectName,
  expenses,
  activities,
  team
}: ProjectDashboardTabProps): React.JSX.Element {
  const dashboard = useProjectDashboard(expenses, activities, team)
  const [isGenerating, setIsGenerating] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)
  const teamLabel =
    dashboard.collaboratorCount === 0
      ? 'Nenhum colaborador na equipe'
      : `${dashboard.collaboratorCount} ${
          dashboard.collaboratorCount === 1 ? 'colaborador' : 'colaboradores'
        } na equipe`

  async function handleGenerateReport(): Promise<void> {
    setIsGenerating(true)
    setReportError(null)
    const input: GenerateProjectReportInput = {
      projectName,
      projectData: {
        expenses: expenses.map(({ expense_date, description, amount }) => ({
          expense_date,
          description,
          amount
        })),
        activities: activities.map(
          ({ activity_date, collaborator_name, hours_worked, total_payment }) => ({
            activity_date,
            collaborator_name,
            hours_worked,
            total_payment
          })
        ),
        totals: {
          totalInvestment: dashboard.totalInvestment,
          totalExpenses: dashboard.totalExpenses,
          laborCost: dashboard.laborCost
        }
      }
    }

    try {
      const filePath = await window.api.reports.generate(input)
      window.alert(`Relatório PDF salvo em:\n${filePath}`)
    } catch (cause) {
      setReportError(
        getErrorMessage(cause, 'Não foi possível gerar o relatório PDF. Tente novamente.')
      )
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <section className="project-dashboard" aria-labelledby="project-dashboard-heading">
      <header className="project-dashboard-heading">
        <div>
          <h3 id="project-dashboard-heading">Resumo do projeto</h3>
          <p>Totais acumulados com base nos registros atuais.</p>
        </div>
        <div className="project-dashboard-actions">
          <span>{teamLabel}</span>
          <button
            className="primary-button"
            type="button"
            disabled={isGenerating}
            onClick={handleGenerateReport}
          >
            {isGenerating ? 'Gerando...' : 'Gerar Relatório PDF'}
          </button>
        </div>
      </header>

      {reportError && (
        <p className="notice error-notice" role="alert">
          {reportError}
        </p>
      )}

      <div className="project-dashboard-cards">
        <article className="project-dashboard-card project-dashboard-card-investment">
          <h4>Investimento total</h4>
          <p className="project-dashboard-value">{formatCurrencyBRL(dashboard.totalInvestment)}</p>
          <p className="project-dashboard-description">Despesas e pagamentos de mão de obra.</p>
        </article>
        <article className="project-dashboard-card">
          <h4>Gastos totais</h4>
          <p className="project-dashboard-value">{formatCurrencyBRL(dashboard.totalExpenses)}</p>
          <p className="project-dashboard-description">Despesas registradas no projeto.</p>
        </article>
        <article className="project-dashboard-card">
          <h4>Custo de mão de obra</h4>
          <p className="project-dashboard-value">{formatCurrencyBRL(dashboard.laborCost)}</p>
          <p className="project-dashboard-description">Pagamentos lançados no diário.</p>
        </article>
        <article className="project-dashboard-card project-dashboard-card-hours">
          <h4>Horas trabalhadas</h4>
          <p className="project-dashboard-value">
            {formatHoursWorked(dashboard.hoursWorked)} <span>h</span>
          </p>
          <p className="project-dashboard-description">Horas somadas nos registros diários.</p>
        </article>
      </div>
    </section>
  )
}
