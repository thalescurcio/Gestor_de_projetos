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
  BureaucraticStep,
  CollaboratorTask,
  DailyActivity,
  ProjectCollaborator,
  ProjectEvent,
  ProjectExpense
} from '../../../../shared/project-workspace'
import type { GenerateProjectReportInput } from '../../../../shared/project-report'
import { useProjectDashboard } from '../../hooks/useProjectDashboard'
import { getEventTiming } from '../../utils/agenda'
import {
  getCollaboratorLaborTotals,
  getMonthlyExpenseTotals,
  getMonthlyLaborTotals,
  getOverdueBureaucraticSteps,
  getOverdueTasks,
  getUpcomingEvents
} from '../../utils/dashboard'
import {
  formatCurrencyBRL,
  formatDateBR,
  formatHoursWorked,
  getErrorMessage,
  getTodayIsoDate
} from '../../utils/formatters'

const costShareFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 1
})

interface ProjectDashboardTabProps {
  projectId: number
  expenses: ProjectExpense[]
  activities: DailyActivity[]
  team: ProjectCollaborator[]
  tasks: CollaboratorTask[]
  events: ProjectEvent[]
  bureaucraticSteps: BureaucraticStep[]
}

const eventTypeLabels: Record<ProjectEvent['event_type'], string> = {
  reuniao: 'Reunião',
  prazo: 'Prazo',
  entrega: 'Entrega'
}

export function ProjectDashboardTab({
  projectId,
  expenses,
  activities,
  team,
  tasks,
  events,
  bureaucraticSteps
}: ProjectDashboardTabProps): React.JSX.Element {
  const dashboard = useProjectDashboard(expenses, activities, team)
  const monthlyExpenses = useMemo(() => getMonthlyExpenseTotals(expenses), [expenses])
  const monthlyLabor = useMemo(() => getMonthlyLaborTotals(activities), [activities])
  const collaboratorLabor = useMemo(
    () => getCollaboratorLaborTotals(activities, team),
    [activities, team]
  )
  const today = getTodayIsoDate()
  const overdueTasks = useMemo(() => getOverdueTasks(tasks, today), [tasks, today])
  const overdueSteps = useMemo(
    () => getOverdueBureaucraticSteps(bureaucraticSteps, today),
    [bureaucraticSteps, today]
  )
  const upcomingEvents = useMemo(() => getUpcomingEvents(events, today, 5), [events, today])
  const teamNameById = useMemo(
    () => new Map(team.map((member) => [member.id, member.name])),
    [team]
  )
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
    const input: GenerateProjectReportInput = { project_id: projectId }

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
          <p className="project-dashboard-description">
            Horas de projeto: colaboradores no mesmo dia e horário contam uma única vez. Soma por
            colaborador: {formatHoursWorked(dashboard.personHoursWorked)}h.
          </p>
          {collaboratorLabor.some((totals) => totals.hours > 0) && (
            <ul className="project-dashboard-hours-by-collaborator">
              {collaboratorLabor
                .filter((totals) => totals.hours > 0)
                .map((totals) => (
                  <li key={totals.collaboratorId ?? 'projeto'}>
                    <span>{totals.name}</span>
                    <strong>{formatHoursWorked(totals.hours)}h</strong>
                  </li>
                ))}
            </ul>
          )}
        </article>
      </div>

      <div className="projects-panel">
        <div className="panel-heading workspace-panel-heading">
          <div>
            <h3 id="dashboard-pending-heading">A vencer e atrasados</h3>
            <p>Tarefas e etapas vencidas e próximos eventos do projeto.</p>
          </div>
        </div>
        {overdueTasks.length === 0 && overdueSteps.length === 0 && upcomingEvents.length === 0 ? (
          <p className="notice empty-notice">Nenhuma pendência vencida e nenhum evento próximo.</p>
        ) : (
          <ul className="document-list">
            {overdueTasks.map((task) => (
              <li key={`task-${task.id}`}>
                <div>
                  <strong>{task.title}</strong>
                  <span>
                    Tarefa atrasada · {teamNameById.get(task.collaborator_id) ?? 'Colaborador'} ·
                    prazo {formatDateBR(task.due_date)}
                  </span>
                </div>
              </li>
            ))}
            {overdueSteps.map((step) => (
              <li key={`step-${step.id}`}>
                <div>
                  <strong>{step.title}</strong>
                  <span>
                    Etapa atrasada · prazo {step.due_date ? formatDateBR(step.due_date) : '—'}
                  </span>
                </div>
              </li>
            ))}
            {upcomingEvents.map((event) => (
              <li key={`event-${event.id}`}>
                <div>
                  <strong>{event.title}</strong>
                  <span>
                    {getEventTiming(event) === 'current'
                      ? 'Acontecendo agora'
                      : eventTypeLabels[event.event_type]}{' '}
                    · {formatDateBR(event.event_date)} às {event.event_time}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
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
              <p className="visually-hidden">
                Despesas por mês:{' '}
                {monthlyExpenses
                  .map((item) => `${item.label} ${formatCurrencyBRL(item.amount)}`)
                  .join('; ')}
              </p>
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

        <article className="project-dashboard-chart-card">
          <header className="project-dashboard-chart-heading">
            <h4>Mão de obra por mês</h4>
            <p>Pagamentos das atividades registradas ao longo do projeto</p>
          </header>
          {monthlyLabor.length === 0 || !monthlyLabor.some((item) => item.amount > 0) ? (
            <div className="project-dashboard-chart-empty">Sem dados para exibir</div>
          ) : (
            <div
              className="project-dashboard-chart-plot"
              role="group"
              aria-label="Gráfico de mão de obra mensal em reais"
            >
              <p className="visually-hidden">
                Mão de obra por mês:{' '}
                {monthlyLabor
                  .map((item) => `${item.label} ${formatCurrencyBRL(item.amount)}`)
                  .join('; ')}
              </p>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyLabor} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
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
                    name="Mão de obra"
                    fill="var(--accent)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </div>

      <div className="projects-panel">
        <div className="panel-heading workspace-panel-heading">
          <div>
            <h3 id="dashboard-labor-heading">Mão de obra por colaborador</h3>
            <p>Horas e pagamentos das atividades registradas.</p>
          </div>
        </div>
        {collaboratorLabor.length === 0 ? (
          <p className="notice empty-notice">Nenhuma atividade registrada neste projeto.</p>
        ) : (
          <div className="table-wrapper">
            <table className="workspace-table">
              <thead>
                <tr>
                  <th scope="col">Colaborador</th>
                  <th scope="col">Horas</th>
                  <th scope="col">Pagamento</th>
                </tr>
              </thead>
              <tbody>
                {collaboratorLabor.map((totals) => (
                  <tr key={totals.collaboratorId ?? 'projeto'}>
                    <th scope="row">{totals.name}</th>
                    <td>{formatHoursWorked(totals.hours)}h</td>
                    <td>{formatCurrencyBRL(totals.payment)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
