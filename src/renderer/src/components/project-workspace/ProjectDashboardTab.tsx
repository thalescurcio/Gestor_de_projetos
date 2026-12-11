import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import type {
  DailyActivity,
  ProjectCollaborator,
  ProjectExpense
} from '../../../../shared/project-workspace'
import type { GenerateProjectReportInput } from '../../../../shared/project-report'
import { useProjectDashboard } from '../../hooks/useProjectDashboard'
import { getMonthlyExpenseTotals } from '../../utils/dashboard'
import { sortDailyActivitiesByDate } from '../../utils/daily-activity-filter'
import { formatCurrencyBRL, formatHoursWorked, getErrorMessage } from '../../utils/formatters'

const costShareFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 1
})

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
  const monthlyExpenses = useMemo(() => getMonthlyExpenseTotals(expenses), [expenses])
  const costBreakdown = [
    { name: 'Gastos Operacionais', value: dashboard.totalExpenses, color: 'var(--danger)' },
    { name: 'Custo de Mão de Obra', value: dashboard.laborCost, color: 'var(--accent)' }
  ].filter((item) => item.value > 0)
  const [isGenerating, setIsGenerating] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)
  const [reportSuccess, setReportSuccess] = useState<string | null>(null)
  const teamLabel =
    dashboard.collaboratorCount === 0
      ? 'Nenhum colaborador na equipe'
      : `${dashboard.collaboratorCount} ${
          dashboard.collaboratorCount === 1 ? 'colaborador' : 'colaboradores'
        } na equipe`

  async function handleGenerateReport(): Promise<void> {
    setIsGenerating(true)
    setReportError(null)
    setReportSuccess(null)
    const input: GenerateProjectReportInput = {
      projectName,
      projectData: {
        expenses: expenses.map(({ expense_date, description, amount }) => ({
          expense_date,
          description,
          amount
        })),
        activities: sortDailyActivitiesByDate(activities, 'asc').map(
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
      setReportSuccess(`Relatório PDF salvo em: ${filePath}`)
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

      {reportSuccess && (
        <p className="notice" role="status">
          {reportSuccess}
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

      <div className="project-dashboard-charts">
        <article className="project-dashboard-chart-card">
          <header className="project-dashboard-chart-heading">
            <h4>Composição dos custos</h4>
            <p>Despesas operacionais e mão de obra</p>
          </header>
          {costBreakdown.length === 0 ? (
            <div className="project-dashboard-chart-empty">Sem dados para exibir</div>
          ) : (
            <>
              <div className="project-dashboard-chart-plot" role="group">
                <p className="visually-hidden">
                  Distribuição de custos:{' '}
                  {costBreakdown
                    .map(
                      (item) =>
                        `${item.name}, ${formatCurrencyBRL(item.value)}, ${costShareFormatter.format(
                          item.value / dashboard.totalInvestment
                        )}`
                    )
                    .join('; ')}
                  .
                </p>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={costBreakdown}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="58%"
                      outerRadius="82%"
                      paddingAngle={3}
                      stroke="var(--surface)"
                      strokeWidth={3}
                    >
                      {costBreakdown.map((item) => (
                        <Cell key={item.name} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatCurrencyBRL(Number(value ?? 0))}
                      contentStyle={{
                        borderRadius: 'var(--radius-md)',
                        borderColor: 'var(--border)',
                        boxShadow: 'var(--shadow-md)'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="project-dashboard-chart-legend">
                {costBreakdown.map((item) => (
                  <li key={item.name}>
                    <span
                      className="project-dashboard-chart-legend-marker"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span>{item.name}</span>
                    <strong>
                      {formatCurrencyBRL(item.value)} ·{' '}
                      {costShareFormatter.format(item.value / dashboard.totalInvestment)}
                    </strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </article>

        <article className="project-dashboard-chart-card">
          <header className="project-dashboard-chart-heading">
            <h4>Despesas por mês</h4>
            <p>Valores registrados ao longo do projeto</p>
          </header>
          {monthlyExpenses.length === 0 || !monthlyExpenses.some((item) => item.amount > 0) ? (
            <div className="project-dashboard-chart-empty">Sem dados para exibir</div>
          ) : (
            <div
              className="project-dashboard-chart-plot"
              role="group"
              aria-label="Gráfico de despesas mensais em reais"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyExpenses} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    minTickGap={18}
                  />
                  <YAxis
                    width={72}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    tickFormatter={(value: number) =>
                      new Intl.NumberFormat('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                        notation: 'compact',
                        maximumFractionDigits: 1
                      }).format(value)
                    }
                  />
                  <Tooltip
                    formatter={(value) => formatCurrencyBRL(Number(value ?? 0))}
                    contentStyle={{
                      borderRadius: 'var(--radius-md)',
                      borderColor: 'var(--border)',
                      boxShadow: 'var(--shadow-md)'
                    }}
                  />
                  <Bar
                    dataKey="amount"
                    name="Despesas"
                    fill="var(--danger)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </div>
    </section>
  )
}
