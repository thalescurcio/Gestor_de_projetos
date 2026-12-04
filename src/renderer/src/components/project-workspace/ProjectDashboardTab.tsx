import type {
  DailyActivity,
  ProjectCollaborator,
  ProjectExpense
} from '../../../../shared/project-workspace'
import { useProjectDashboard } from '../../hooks/useProjectDashboard'
import { formatCurrencyBRL, formatHoursWorked } from '../../utils/formatters'

interface ProjectDashboardTabProps {
  expenses: ProjectExpense[]
  activities: DailyActivity[]
  team: ProjectCollaborator[]
}

export function ProjectDashboardTab({
  expenses,
  activities,
  team
}: ProjectDashboardTabProps): React.JSX.Element {
  const dashboard = useProjectDashboard(expenses, activities, team)
  const teamLabel =
    dashboard.collaboratorCount === 0
      ? 'Nenhum colaborador na equipe'
      : `${dashboard.collaboratorCount} ${
          dashboard.collaboratorCount === 1 ? 'colaborador' : 'colaboradores'
        } na equipe`

  return (
    <section className="project-dashboard" aria-labelledby="project-dashboard-heading">
      <header className="project-dashboard-heading">
        <div>
          <h3 id="project-dashboard-heading">Resumo do projeto</h3>
          <p>Totais acumulados com base nos registros atuais.</p>
        </div>
        <span>{teamLabel}</span>
      </header>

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
