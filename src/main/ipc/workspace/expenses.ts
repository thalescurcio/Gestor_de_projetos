import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  ProjectExpense,
  ProjectExpenseInput,
  UpdateProjectExpenseInput
} from '../../../shared/project-workspace'
import { assertProjectExists } from '../../db/assertions'
import {
  asRecord,
  isDateString,
  isPositiveId,
  requireId,
  roundCurrency
} from '../../utils/validation'

export function registerProjectExpenseHandlers(database: Database.Database): void {
  ipcMain.handle('project-expenses:list', (_event, projectId: unknown): ProjectExpense[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], ProjectExpense>(
        `SELECT id, project_id, expense_date, expense_type, description,
                justification, amount, third_party_name, service_name, created_at, updated_at
         FROM project_expenses
         WHERE project_id = ?
         ORDER BY expense_date DESC, id DESC
         LIMIT 2000`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('project-expenses:create', (_event, value: unknown): ProjectExpense => {
    if (!isProjectExpenseInput(value)) {
      throw new Error('Os dados da despesa são inválidos.')
    }

    const input = validateProjectExpenseInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string, string, string, number, string | null, string | null]>(
        `INSERT INTO project_expenses
           (project_id, expense_date, expense_type, description, justification, amount,
            third_party_name, service_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.expense_date,
        input.expense_type,
        input.description,
        input.justification,
        input.amount,
        input.third_party_name,
        input.service_name
      )

    return getProjectExpense(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('project-expenses:update', (_event, value: unknown): ProjectExpense => {
    if (!isUpdateProjectExpenseInput(value)) {
      throw new Error('Os dados da despesa são inválidos.')
    }

    const input = validateProjectExpenseInput(value)
    const result = database
      .prepare<
        [string, string, string, string, number, string | null, string | null, number, number]
      >(
        `UPDATE project_expenses
         SET expense_date = ?, expense_type = ?, description = ?, justification = ?,
             amount = ?, third_party_name = ?, service_name = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.expense_date,
        input.expense_type,
        input.description,
        input.justification,
        input.amount,
        input.third_party_name,
        input.service_name,
        value.id,
        input.project_id
      )

    if (result.changes === 0) throw new Error('A despesa não foi encontrada.')
    return getProjectExpense(database, input.project_id, value.id)
  })

  ipcMain.handle('project-expenses:delete', (_event, value: unknown): void => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados da despesa são inválidos.')
    const id = requireId(input.id, 'despesa')
    const projectId = requireId(input.project_id, 'projeto')
    deleteProjectExpense(database, id, projectId)
  })
}

export function deleteProjectExpense(
  database: Database.Database,
  id: number,
  projectId: number
): void {
  const result = database
    .prepare<[number, number]>('DELETE FROM project_expenses WHERE id = ? AND project_id = ?')
    .run(id, projectId)
  if (result.changes === 0) {
    throw new Error('A despesa não foi encontrada neste projeto.')
  }
}

function isProjectExpenseInput(value: unknown): value is ProjectExpenseInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isDateString(record.expense_date) &&
    (record.expense_type === 'supply' ||
      record.expense_type === 'third_party' ||
      record.expense_type === 'subscription' ||
      record.expense_type === 'documentation') &&
    typeof record.description === 'string' &&
    typeof record.justification === 'string' &&
    typeof record.amount === 'number' &&
    Number.isFinite(record.amount) &&
    record.amount >= 0 &&
    (record.third_party_name === null || typeof record.third_party_name === 'string') &&
    (record.service_name === null || typeof record.service_name === 'string')
  )
}

function isUpdateProjectExpenseInput(value: unknown): value is UpdateProjectExpenseInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isProjectExpenseInput(value)
}

function validateProjectExpenseInput(input: ProjectExpenseInput): ProjectExpenseInput {
  const validatedInput = {
    ...input,
    description: input.description.trim(),
    justification: input.justification.trim(),
    third_party_name:
      input.expense_type === 'third_party' ? input.third_party_name?.trim() || null : null,
    service_name: input.expense_type === 'subscription' ? input.service_name?.trim() || null : null,
    amount: roundCurrency(input.amount)
  }
  if (!validatedInput.description) throw new Error('Informe a descrição da despesa.')
  if (!validatedInput.justification) throw new Error('Informe a justificativa da despesa.')
  if (validatedInput.description.length > 2000) {
    throw new Error('A descrição da despesa excede o limite de 2000 caracteres.')
  }
  if (validatedInput.justification.length > 2000) {
    throw new Error('A justificativa da despesa excede o limite de 2000 caracteres.')
  }
  if (validatedInput.third_party_name !== null && validatedInput.third_party_name.length > 200) {
    throw new Error('O nome do terceiro excede o limite de 200 caracteres.')
  }
  if (validatedInput.service_name !== null && validatedInput.service_name.length > 200) {
    throw new Error('O nome do serviço excede o limite de 200 caracteres.')
  }
  if (validatedInput.amount > 999999999) {
    throw new Error('O valor da despesa excede o limite permitido.')
  }
  if (validatedInput.expense_type === 'third_party' && !validatedInput.third_party_name) {
    throw new Error('Informe o nome do trabalhador ou fornecedor terceiro.')
  }
  if (validatedInput.expense_type === 'subscription' && !validatedInput.service_name) {
    throw new Error('Informe o nome do serviço da assinatura.')
  }
  return validatedInput
}

function getProjectExpense(
  database: Database.Database,
  projectId: number,
  expenseId: number
): ProjectExpense {
  const expense = database
    .prepare<[number, number], ProjectExpense>(
      `SELECT id, project_id, expense_date, expense_type, description,
              justification, amount, third_party_name, service_name, created_at, updated_at
       FROM project_expenses WHERE project_id = ? AND id = ?`
    )
    .get(projectId, expenseId)
  if (!expense) throw new Error('Não foi possível recuperar a despesa.')
  return expense
}
