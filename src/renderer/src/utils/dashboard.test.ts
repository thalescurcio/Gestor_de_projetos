import { describe, expect, it } from 'vitest'
import type {
  BureaucraticStep,
  CollaboratorTask,
  DailyActivity,
  ProjectCollaborator,
  ProjectEvent,
  ProjectExpense
} from '../../../shared/project-workspace'
import {
  getCollaboratorLaborTotals,
  getExpandedExpenseTotal,
  getMonthlyExpenseTotals,
  getMonthlyLaborTotals,
  getOverdueBureaucraticSteps,
  getOverdueTasks,
  getProjectHoursWorked,
  getUpcomingEvents
} from './dashboard'

function createExpense(
  expense_date: string,
  amount: number,
  overrides: Partial<ProjectExpense> = {}
): ProjectExpense {
  return {
    id: 1,
    project_id: 1,
    expense_date,
    expense_type: 'supply',
    description: 'Material',
    justification: '',
    amount,
    created_at: expense_date,
    updated_at: expense_date,
    ...overrides,
    third_party_name: overrides.third_party_name ?? null,
    service_name: overrides.service_name ?? null
  }
}

describe('getMonthlyExpenseTotals', () => {
  it('groups expenses by month, rounds totals, and sorts them chronologically', () => {
    expect(
      getMonthlyExpenseTotals([
        createExpense('2026-02-02', 3.335),
        createExpense('2026-01-15', 4.5),
        createExpense('2026-02-20', 2)
      ])
    ).toEqual([
      { month: '2026-01', label: 'jan/26', amount: 4.5 },
      { month: '2026-02', label: 'fev/26', amount: 5.34 }
    ])
  })

  it('returns no chart data when there are no expenses', () => {
    expect(getMonthlyExpenseTotals([])).toEqual([])
  })

  it('expands a monthly subscription from its first charge through the given month', () => {
    const subscription = createExpense('2026-01-10', 50, {
      expense_type: 'subscription',
      service_name: 'Google Workspace',
      description: 'Assinatura mensal'
    })

    expect(getMonthlyExpenseTotals([subscription], '2026-03-31')).toEqual([
      { month: '2026-01', label: 'jan/26', amount: 50 },
      { month: '2026-02', label: 'fev/26', amount: 50 },
      { month: '2026-03', label: 'mar/26', amount: 50 }
    ])
    expect(getExpandedExpenseTotal([subscription], '2026-03-31')).toBe(150)
  })

  it('counts a future subscription once, in its first charge month', () => {
    const subscription = createExpense('2027-01-10', 50, {
      expense_type: 'subscription',
      service_name: 'Domínio'
    })

    expect(getMonthlyExpenseTotals([subscription], '2026-03-31')).toEqual([
      { month: '2027-01', label: 'jan/27', amount: 50 }
    ])
  })

  it('does not expand non-subscription expenses', () => {
    expect(getExpandedExpenseTotal([createExpense('2026-01-10', 80)], '2026-12-31')).toBe(80)
  })
})

function createActivity(overrides: Partial<DailyActivity>): DailyActivity {
  return {
    id: 1,
    project_id: 1,
    collaborator_id: 10,
    collaborator_name: 'Ana Souza',
    activity_date: '2026-01-10',
    title: 'Atividade',
    description: 'Atividade',
    hours_worked: 2,
    hourly_rate_snapshot: 50,
    total_payment: 100,
    created_at: '2026-01-10 09:00:00',
    updated_at: '2026-01-10 09:00:00',
    ...overrides,
    start_time: overrides.start_time ?? null,
    end_time: overrides.end_time ?? null
  }
}

function createTeamMember(name: string, id: number): ProjectCollaborator {
  return {
    id,
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '.')}@exemplo.com`,
    role: 'Técnica',
    default_hourly_rate: 50,
    is_active: true,
    assigned_at: '2026-01-01 09:00:00'
  }
}

describe('getMonthlyLaborTotals', () => {
  it('groups labour payments by month', () => {
    expect(
      getMonthlyLaborTotals([
        createActivity({ activity_date: '2026-02-01', total_payment: 150 }),
        createActivity({ id: 2, activity_date: '2026-01-05', total_payment: 100 })
      ])
    ).toEqual([
      { month: '2026-01', label: 'jan/26', amount: 100 },
      { month: '2026-02', label: 'fev/26', amount: 150 }
    ])
  })
})

describe('getCollaboratorLaborTotals', () => {
  it('totals per collaborator, includes idle team members and unassigned work', () => {
    expect(
      getCollaboratorLaborTotals(
        [
          createActivity({ hours_worked: 2, total_payment: 100 }),
          createActivity({
            id: 2,
            collaborator_id: 20,
            collaborator_name: 'Bruno Lima',
            hours_worked: 4,
            total_payment: 200
          }),
          createActivity({
            id: 3,
            collaborator_id: null,
            collaborator_name: null,
            hours_worked: 1,
            total_payment: 0
          })
        ],
        [createTeamMember('Ana Souza', 10), createTeamMember('Carla Reis', 30)]
      )
    ).toEqual([
      { collaboratorId: 20, name: 'Bruno Lima', hours: 4, payment: 200 },
      { collaboratorId: 10, name: 'Ana Souza', hours: 2, payment: 100 },
      { collaboratorId: 30, name: 'Carla Reis', hours: 0, payment: 0 },
      { collaboratorId: null, name: 'Projeto', hours: 1, payment: 0 }
    ])
  })
})

describe('getProjectHoursWorked', () => {
  it('counts collaborators working at the same time on the same day only once', () => {
    expect(
      getProjectHoursWorked([
        createActivity({
          activity_date: '2026-01-10',
          start_time: '14:00',
          end_time: '19:00',
          hours_worked: 5
        }),
        createActivity({
          id: 2,
          collaborator_id: 20,
          collaborator_name: 'Bruno Lima',
          activity_date: '2026-01-10',
          start_time: '14:00',
          end_time: '19:00',
          hours_worked: 5
        })
      ])
    ).toBe(5)
  })

  it('sums distinct schedules on the same day', () => {
    expect(
      getProjectHoursWorked([
        createActivity({
          activity_date: '2026-01-10',
          start_time: '09:00',
          end_time: '11:00',
          hours_worked: 2
        }),
        createActivity({
          id: 2,
          collaborator_id: 20,
          collaborator_name: 'Bruno Lima',
          activity_date: '2026-01-10',
          start_time: '14:00',
          end_time: '16:00',
          hours_worked: 2
        })
      ])
    ).toBe(4)
  })

  it('merges partially overlapping intervals and keeps other days separate', () => {
    expect(
      getProjectHoursWorked([
        createActivity({
          activity_date: '2026-01-10',
          start_time: '14:00',
          end_time: '19:00',
          hours_worked: 5
        }),
        createActivity({
          id: 2,
          collaborator_id: 20,
          collaborator_name: 'Bruno Lima',
          activity_date: '2026-01-10',
          start_time: '17:00',
          end_time: '20:00',
          hours_worked: 3
        }),
        createActivity({
          id: 3,
          collaborator_id: 20,
          collaborator_name: 'Bruno Lima',
          activity_date: '2026-01-11',
          start_time: '17:00',
          end_time: '20:00',
          hours_worked: 3
        })
      ])
    ).toBe(9)
  })

  it('falls back to declared hours for activities without a time range', () => {
    expect(
      getProjectHoursWorked([
        createActivity({ hours_worked: 2 }),
        createActivity({
          id: 2,
          activity_date: '2026-01-11',
          start_time: '14:00',
          end_time: '19:00',
          hours_worked: 5
        })
      ])
    ).toBe(7)
  })
})

function createTask(overrides: Partial<CollaboratorTask>): CollaboratorTask {
  return {
    id: 1,
    project_id: 1,
    collaborator_id: 10,
    title: 'Tarefa',
    description: '',
    due_date: '2026-01-10',
    status: 'pending',
    created_at: '2026-01-01 09:00:00',
    updated_at: '2026-01-01 09:00:00',
    ...overrides
  }
}

describe('getOverdueTasks', () => {
  it('returns unfinished past-due tasks sorted by due date', () => {
    expect(
      getOverdueTasks(
        [
          createTask({ id: 2, due_date: '2026-01-05' }),
          createTask({ id: 1, due_date: '2026-01-01', status: 'in_progress' }),
          createTask({ id: 3, due_date: '2026-01-02', status: 'completed' }),
          createTask({ id: 4, due_date: '2026-12-01' })
        ],
        '2026-01-10'
      ).map((task) => task.id)
    ).toEqual([1, 2])
  })
})

function createStep(overrides: Partial<BureaucraticStep>): BureaucraticStep {
  return {
    id: 1,
    project_id: 1,
    title: 'Etapa',
    description: '',
    status: 'pending',
    due_date: '2026-01-05',
    created_at: '2026-01-01 09:00:00',
    updated_at: '2026-01-01 09:00:00',
    ...overrides
  }
}

describe('getOverdueBureaucraticSteps', () => {
  it('returns unfinished steps with a past due date only', () => {
    expect(
      getOverdueBureaucraticSteps(
        [
          createStep({ id: 1 }),
          createStep({ id: 2, due_date: null }),
          createStep({ id: 3, status: 'completed', due_date: '2026-01-01' }),
          createStep({ id: 4, due_date: '2026-02-01' })
        ],
        '2026-01-10'
      ).map((step) => step.id)
    ).toEqual([1])
  })
})

function createEvent(overrides: Partial<ProjectEvent>): ProjectEvent {
  return {
    id: 1,
    project_id: 1,
    title: 'Evento',
    description: '',
    event_date: '2026-01-12',
    event_time: '09:00',
    event_type: 'prazo',
    created_at: '2026-01-01 09:00:00',
    ...overrides
  }
}

describe('getUpcomingEvents', () => {
  it('returns the next events from today sorted by date and time', () => {
    expect(
      getUpcomingEvents(
        [
          createEvent({ id: 2, event_date: '2026-01-12', event_time: '10:00' }),
          createEvent({ id: 1, event_date: '2026-01-12', event_time: '09:00' }),
          createEvent({ id: 3, event_date: '2026-01-09' }),
          createEvent({ id: 4, event_date: '2026-01-20' })
        ],
        '2026-01-10',
        2
      ).map((event) => event.id)
    ).toEqual([1, 2])
  })
})
