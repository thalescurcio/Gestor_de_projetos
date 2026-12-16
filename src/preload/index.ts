import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../shared/collaborator'
import type { AppApi, CreateProjectInput, Project, UpdateProjectInput } from '../shared/project'
import type { ApiSettingsStatus, SaveApiKeysInput } from '../shared/settings'
import type { GlobalSearchResults } from '../shared/global-search'
import type { GenerateProjectReportInput } from '../shared/project-report'
import type {
  CreateQuotationInput,
  DeleteQuotationInput,
  UpdateQuotationInput,
  MercadoLivreShippingQuote,
  MercadoLivreShippingRequest,
  ProductSearchResult,
  Quotation,
  ShippingOption,
  ShippingRequest
} from '../shared/quotation'
import type {
  AttachProjectDocumentInput,
  AttachProjectReferenceDocumentInput,
  BureaucraticStep,
  BureaucraticStepInput,
  CollaboratorTask,
  CollaboratorTaskInput,
  DeleteBureaucraticStepInput,
  DeleteProjectDocumentInput,
  DeleteProjectExpenseInput,
  DeleteProjectEventInput,
  DailyActivity,
  DailyActivityImportInput,
  DeleteCollaboratorTaskInput,
  DeleteDailyActivityInput,
  DeleteMeetingReportInput,
  DailyActivityImportResult,
  DailyActivityInput,
  CreateProjectCollaboratorInput,
  MeetingReport,
  MeetingReportInput,
  ProjectCollaborator,
  ProjectCollaboratorInput,
  ProjectDocument,
  ProjectExpense,
  ProjectExpenseInput,
  ProjectEvent,
  ProjectEventInput,
  UpdateBureaucraticStepInput,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput,
  UpdateMeetingReportInput,
  UpdateProjectEventInput,
  UpdateProjectReferenceInput,
  UpdateProjectExpenseInput,
  UploadProjectDocumentInput,
  CreateProjectReferenceLinkInput,
  CreateProjectReferenceDocumentInput,
  DeleteProjectReferenceInput,
  ProjectReference,
  ProjectReferenceCategory,
  CorrectionRecord,
  CorrectionRecordInput,
  DeleteCorrectionRecordInput,
  UpdateCorrectionRecordInput
} from '../shared/project-workspace'

// Custom APIs for renderer
const api: AppApi = {
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),
  backupDatabase: async (): Promise<boolean> => {
    const result: unknown = await ipcRenderer.invoke('app:backup-database')
    if (typeof result !== 'boolean') {
      throw new Error('A resposta do IPC app:backup-database tem um formato inválido.')
    }
    return result
  },
  globalSearch: async (term: string): Promise<GlobalSearchResults> => {
    const results: unknown = await ipcRenderer.invoke('app:global-search', term)
    if (!isGlobalSearchResults(results)) {
      throw new Error('A resposta do IPC app:global-search tem um formato inválido.')
    }
    return results
  },
  projects: {
    list: async (): Promise<Project[]> => {
      const projects: unknown = await ipcRenderer.invoke('projects:list')

      if (!Array.isArray(projects) || !projects.every(isProject)) {
        throw new Error('A resposta do IPC projects:list tem um formato inválido.')
      }

      return projects
    },
    create: async (input: CreateProjectInput): Promise<Project> => {
      const project: unknown = await ipcRenderer.invoke('projects:create', input)

      if (!isProject(project)) {
        throw new Error('A resposta do IPC projects:create tem um formato inválido.')
      }

      return project
    },
    update: async (input: UpdateProjectInput): Promise<Project> => {
      const project: unknown = await ipcRenderer.invoke('projects:update', input)

      if (!isProject(project)) {
        throw new Error('A resposta do IPC projects:update tem um formato inválido.')
      }

      return project
    },
    delete: async (id: number): Promise<void> => {
      await ipcRenderer.invoke('projects:delete', id)
    }
  },
  restoreDatabase: async (): Promise<boolean> => {
    const restored: unknown = await ipcRenderer.invoke('app:restore-database')
    if (typeof restored !== 'boolean') {
      throw new Error('A resposta do IPC app:restore-database tem um formato inválido.')
    }
    return restored
  },
  collaborators: {
    list: async (): Promise<Collaborator[]> => {
      const collaborators: unknown = await ipcRenderer.invoke('collaborators:list')

      if (!Array.isArray(collaborators) || !collaborators.every(isCollaborator)) {
        throw new Error('A resposta do IPC collaborators:list tem um formato inválido.')
      }

      return collaborators
    },
    create: async (input: CreateCollaboratorInput): Promise<Collaborator> => {
      const collaborator: unknown = await ipcRenderer.invoke('collaborators:create', input)

      if (!isCollaborator(collaborator)) {
        throw new Error('A resposta do IPC collaborators:create tem um formato inválido.')
      }

      return collaborator
    },
    update: async (input: UpdateCollaboratorInput): Promise<Collaborator> => {
      const collaborator: unknown = await ipcRenderer.invoke('collaborators:update', input)

      if (!isCollaborator(collaborator)) {
        throw new Error('A resposta do IPC collaborators:update tem um formato inválido.')
      }

      return collaborator
    }
  },
  projectWorkspace: {
    team: {
      list: async (projectId: number): Promise<ProjectCollaborator[]> => {
        const collaborators: unknown = await ipcRenderer.invoke(
          'project-collaborators:list',
          projectId
        )
        if (!isArrayOf(collaborators, isProjectCollaborator)) {
          throw new Error('A resposta do IPC project-collaborators:list é inválida.')
        }
        return collaborators
      },
      assign: async (input: ProjectCollaboratorInput): Promise<ProjectCollaborator[]> => {
        const collaborators: unknown = await ipcRenderer.invoke(
          'project-collaborators:assign',
          input
        )
        if (!isArrayOf(collaborators, isProjectCollaborator)) {
          throw new Error('A resposta do IPC project-collaborators:assign é inválida.')
        }
        return collaborators
      },
      create: async (input: CreateProjectCollaboratorInput): Promise<ProjectCollaborator[]> => {
        const collaborators: unknown = await ipcRenderer.invoke(
          'project-collaborators:create',
          input
        )
        if (!isArrayOf(collaborators, isProjectCollaborator)) {
          throw new Error('A resposta do IPC project-collaborators:create é inválida.')
        }
        return collaborators
      },
      remove: async (input: ProjectCollaboratorInput): Promise<void> => {
        await ipcRenderer.invoke('project-collaborators:remove', input)
      }
    },
    meetings: {
      list: async (projectId: number): Promise<MeetingReport[]> => {
        const reports: unknown = await ipcRenderer.invoke('meeting-reports:list', projectId)
        if (!isArrayOf(reports, isMeetingReport)) {
          throw new Error('A resposta do IPC meeting-reports:list é inválida.')
        }
        return reports
      },
      create: async (input: MeetingReportInput): Promise<MeetingReport> => {
        const report: unknown = await ipcRenderer.invoke('meeting-reports:create', input)
        if (!isMeetingReport(report)) {
          throw new Error('A resposta do IPC meeting-reports:create é inválida.')
        }
        return report
      },
      update: async (input: UpdateMeetingReportInput): Promise<MeetingReport> => {
        const report: unknown = await ipcRenderer.invoke('meeting-reports:update', input)
        if (!isMeetingReport(report)) {
          throw new Error('A resposta do IPC meeting-reports:update é inválida.')
        }
        return report
      },
      delete: async (input: DeleteMeetingReportInput): Promise<void> => {
        await ipcRenderer.invoke('meeting-reports:delete', input)
      }
    },
    activities: {
      list: async (projectId: number): Promise<DailyActivity[]> => {
        const activities: unknown = await ipcRenderer.invoke('daily-activities:list', projectId)
        if (!isArrayOf(activities, isDailyActivity)) {
          throw new Error('A resposta do IPC daily-activities:list é inválida.')
        }
        return activities
      },
      create: async (input: DailyActivityInput): Promise<DailyActivity> => {
        const activity: unknown = await ipcRenderer.invoke('daily-activities:create', input)
        if (!isDailyActivity(activity)) {
          throw new Error('A resposta do IPC daily-activities:create é inválida.')
        }
        return activity
      },
      update: async (input: UpdateDailyActivityInput): Promise<DailyActivity> => {
        const activity: unknown = await ipcRenderer.invoke('daily-activities:update', input)
        if (!isDailyActivity(activity)) {
          throw new Error('A resposta do IPC daily-activities:update é inválida.')
        }
        return activity
      },
      delete: async (input: DeleteDailyActivityInput): Promise<void> => {
        await ipcRenderer.invoke('daily-activities:delete', input)
      },
      import: async (input: DailyActivityImportInput): Promise<DailyActivityImportResult> => {
        const result: unknown = await ipcRenderer.invoke('daily-activities:import', input)
        if (!isDailyActivityImportResult(result)) {
          throw new Error('A resposta do IPC daily-activities:import é inválida.')
        }
        return result
      }
    },
    documents: {
      list: async (projectId: number): Promise<ProjectDocument[]> => {
        const documents: unknown = await ipcRenderer.invoke('project-documents:list', projectId)
        if (!isArrayOf(documents, isProjectDocument)) {
          throw new Error('A resposta do IPC project-documents:list é inválida.')
        }
        return documents
      },
      listByExpense: async (projectId: number, expenseId: number): Promise<ProjectDocument[]> => {
        const documents: unknown = await ipcRenderer.invoke('project-documents:list-by-expense', {
          project_id: projectId,
          expense_id: expenseId
        })
        if (!isArrayOf(documents, isProjectDocument)) {
          throw new Error('A resposta do IPC project-documents:list-by-expense é inválida.')
        }
        return documents
      },
      listByCorrection: async (
        projectId: number,
        correctionId: number
      ): Promise<ProjectDocument[]> => {
        const documents: unknown = await ipcRenderer.invoke(
          'project-documents:list-by-correction',
          {
            project_id: projectId,
            correction_id: correctionId
          }
        )
        if (!isArrayOf(documents, isProjectDocument)) {
          throw new Error('A resposta do IPC project-documents:list-by-correction é inválida.')
        }
        return documents
      },
      upload: async (input: UploadProjectDocumentInput): Promise<ProjectDocument[]> => {
        const documents: unknown = await ipcRenderer.invoke('project-documents:upload', input)
        if (!isArrayOf(documents, isProjectDocument)) {
          throw new Error('A resposta do IPC project-documents:upload é inválida.')
        }
        return documents
      },
      attach: async (input: AttachProjectDocumentInput): Promise<ProjectDocument> => {
        const document: unknown = await ipcRenderer.invoke('project-documents:attach', input)
        if (!isProjectDocument(document)) {
          throw new Error('A resposta do IPC project-documents:attach é inválida.')
        }
        return document
      },
      delete: async (input: DeleteProjectDocumentInput): Promise<void> => {
        await ipcRenderer.invoke('project-documents:delete', input)
      },
      open: async (documentId: number): Promise<void> => {
        await ipcRenderer.invoke('project-documents:open', documentId)
      }
    },
    expenses: {
      list: async (projectId: number): Promise<ProjectExpense[]> => {
        const expenses: unknown = await ipcRenderer.invoke('project-expenses:list', projectId)
        if (!isArrayOf(expenses, isProjectExpense)) {
          throw new Error('A resposta do IPC project-expenses:list é inválida.')
        }
        return expenses
      },
      create: async (input: ProjectExpenseInput): Promise<ProjectExpense> => {
        const expense: unknown = await ipcRenderer.invoke('project-expenses:create', input)
        if (!isProjectExpense(expense)) {
          throw new Error('A resposta do IPC project-expenses:create é inválida.')
        }
        return expense
      },
      update: async (input: UpdateProjectExpenseInput): Promise<ProjectExpense> => {
        const expense: unknown = await ipcRenderer.invoke('project-expenses:update', input)
        if (!isProjectExpense(expense)) {
          throw new Error('A resposta do IPC project-expenses:update é inválida.')
        }
        return expense
      },
      delete: async (input: DeleteProjectExpenseInput): Promise<void> => {
        await ipcRenderer.invoke('project-expenses:delete', input)
      }
    },
    events: {
      list: async (projectId: number): Promise<ProjectEvent[]> => {
        const events: unknown = await ipcRenderer.invoke('events:list', projectId)
        if (!isArrayOf(events, isProjectEvent)) {
          throw new Error('A resposta do IPC events:list é inválida.')
        }
        return events
      },
      create: async (input: ProjectEventInput): Promise<ProjectEvent> => {
        const event: unknown = await ipcRenderer.invoke('events:create', input)
        if (!isProjectEvent(event)) {
          throw new Error('A resposta do IPC events:create é inválida.')
        }
        return event
      },
      delete: async (input: DeleteProjectEventInput): Promise<void> => {
        await ipcRenderer.invoke('events:delete', input)
      },
      update: async (input: UpdateProjectEventInput): Promise<ProjectEvent> => {
        const event: unknown = await ipcRenderer.invoke('events:update', input)
        if (!isProjectEvent(event)) {
          throw new Error('A resposta do IPC events:update é inválida.')
        }
        return event
      }
    },
    tasks: {
      list: async (projectId: number): Promise<CollaboratorTask[]> => {
        const tasks: unknown = await ipcRenderer.invoke('collaborator-tasks:list', projectId)
        if (!isArrayOf(tasks, isCollaboratorTask)) {
          throw new Error('A resposta do IPC collaborator-tasks:list é inválida.')
        }
        return tasks
      },
      create: async (input: CollaboratorTaskInput): Promise<CollaboratorTask> => {
        const task: unknown = await ipcRenderer.invoke('collaborator-tasks:create', input)
        if (!isCollaboratorTask(task)) {
          throw new Error('A resposta do IPC collaborator-tasks:create é inválida.')
        }
        return task
      },
      update: async (input: UpdateCollaboratorTaskInput): Promise<CollaboratorTask> => {
        const task: unknown = await ipcRenderer.invoke('collaborator-tasks:update', input)
        if (!isCollaboratorTask(task)) {
          throw new Error('A resposta do IPC collaborator-tasks:update é inválida.')
        }
        return task
      },
      delete: async (input: DeleteCollaboratorTaskInput): Promise<void> => {
        await ipcRenderer.invoke('collaborator-tasks:delete', input)
      }
    },
    references: {
      list: async (projectId: number): Promise<ProjectReference[]> => {
        const refs: unknown = await ipcRenderer.invoke('references:list', projectId)
        if (!isArrayOf(refs, isProjectReference)) {
          throw new Error('A resposta do IPC references:list \u00e9 inv\u00e1lida.')
        }
        return refs.map(withDefaultReferenceCategory)
      },
      addLink: async (input: CreateProjectReferenceLinkInput): Promise<ProjectReference> => {
        const ref: unknown = await ipcRenderer.invoke('references:add-link', input)
        if (!isProjectReference(ref)) {
          throw new Error('A resposta do IPC references:add-link \u00e9 inv\u00e1lida.')
        }
        return withDefaultReferenceCategory(ref)
      },
      uploadDocument: async (
        input: CreateProjectReferenceDocumentInput
      ): Promise<ProjectReference | null> => {
        const ref: unknown = await ipcRenderer.invoke('references:upload-document', input)
        if (ref === null) return null
        if (!isProjectReference(ref)) {
          throw new Error('A resposta do IPC references:upload-document \u00e9 inv\u00e1lida.')
        }
        return withDefaultReferenceCategory(ref)
      },
      attachDocument: async (
        input: AttachProjectReferenceDocumentInput
      ): Promise<ProjectReference> => {
        const ref: unknown = await ipcRenderer.invoke('references:attach-document', input)
        if (!isProjectReference(ref)) {
          throw new Error('A resposta do IPC references:attach-document é inválida.')
        }
        return withDefaultReferenceCategory(ref)
      },
      update: async (input: UpdateProjectReferenceInput): Promise<ProjectReference> => {
        const ref: unknown = await ipcRenderer.invoke('references:update', input)
        if (!isProjectReference(ref)) {
          throw new Error('A resposta do IPC references:update é inválida.')
        }
        return withDefaultReferenceCategory(ref)
      },
      delete: async (input: DeleteProjectReferenceInput): Promise<void> => {
        await ipcRenderer.invoke('references:delete', input)
      },
      open: async (referenceId: number): Promise<void> => {
        await ipcRenderer.invoke('references:open', referenceId)
      }
    },
    bureaucracy: {
      list: async (projectId: number): Promise<BureaucraticStep[]> => {
        const steps: unknown = await ipcRenderer.invoke('bureaucracy:list', projectId)
        if (!isArrayOf(steps, isBureaucraticStep)) {
          throw new Error('A resposta do IPC bureaucracy:list é inválida.')
        }
        return steps
      },
      create: async (input: BureaucraticStepInput): Promise<BureaucraticStep> => {
        const step: unknown = await ipcRenderer.invoke('bureaucracy:create', input)
        if (!isBureaucraticStep(step)) {
          throw new Error('A resposta do IPC bureaucracy:create é inválida.')
        }
        return step
      },
      update: async (input: UpdateBureaucraticStepInput): Promise<BureaucraticStep> => {
        const step: unknown = await ipcRenderer.invoke('bureaucracy:update', input)
        if (!isBureaucraticStep(step)) {
          throw new Error('A resposta do IPC bureaucracy:update é inválida.')
        }
        return step
      },
      delete: async (input: DeleteBureaucraticStepInput): Promise<void> => {
        await ipcRenderer.invoke('bureaucracy:delete', input)
      }
    },
    corrections: {
      list: async (projectId: number): Promise<CorrectionRecord[]> => {
        const records: unknown = await ipcRenderer.invoke('correction-records:list', projectId)
        if (!isArrayOf(records, isCorrectionRecord)) {
          throw new Error('A resposta do IPC correction-records:list é inválida.')
        }
        return records
      },
      create: async (input: CorrectionRecordInput): Promise<CorrectionRecord> => {
        const record: unknown = await ipcRenderer.invoke('correction-records:create', input)
        if (!isCorrectionRecord(record)) {
          throw new Error('A resposta do IPC correction-records:create é inválida.')
        }
        return record
      },
      update: async (input: UpdateCorrectionRecordInput): Promise<CorrectionRecord> => {
        const record: unknown = await ipcRenderer.invoke('correction-records:update', input)
        if (!isCorrectionRecord(record)) {
          throw new Error('A resposta do IPC correction-records:update é inválida.')
        }
        return record
      },
      delete: async (input: DeleteCorrectionRecordInput): Promise<void> => {
        await ipcRenderer.invoke('correction-records:delete', input)
      }
    }
  },
  quotations: {
    list: async (projectId: number): Promise<Quotation[]> => {
      const quotations: unknown = await ipcRenderer.invoke('quotations:list', projectId)
      if (!isArrayOf(quotations, isQuotation)) {
        throw new Error('A resposta do IPC quotations:list é inválida.')
      }
      return quotations
    },
    create: async (input: CreateQuotationInput): Promise<Quotation> => {
      const quotation: unknown = await ipcRenderer.invoke('quotations:create', input)
      if (!isQuotation(quotation)) {
        throw new Error('A resposta do IPC quotations:create é inválida.')
      }
      return quotation
    },
    update: async (input: UpdateQuotationInput): Promise<Quotation> => {
      const quotation: unknown = await ipcRenderer.invoke('quotations:update', input)
      if (!isQuotation(quotation)) {
        throw new Error('A resposta do IPC quotations:update é inválida.')
      }
      return quotation
    },
    delete: async (input: DeleteQuotationInput): Promise<void> => {
      await ipcRenderer.invoke('quotations:delete', input)
    },
    searchProducts: async (query: string): Promise<ProductSearchResult[]> => {
      const products: unknown = await ipcRenderer.invoke('quotations:search', query)
      if (!isArrayOf(products, isProductSearchResult)) {
        throw new Error('A resposta do IPC quotations:search é inválida.')
      }
      return products
    },
    lookupMercadoLivreProduct: async (url: string): Promise<ProductSearchResult> => {
      const product: unknown = await ipcRenderer.invoke('quotations:mercadolivre-product', url)
      if (!isProductSearchResult(product)) {
        throw new Error('A resposta do IPC quotations:mercadolivre-product é inválida.')
      }
      return product
    },
    calculateShipping: async (input: ShippingRequest): Promise<ShippingOption[]> => {
      const options: unknown = await ipcRenderer.invoke('quotations:shipping', input)
      if (!isArrayOf(options, isShippingOption)) {
        throw new Error('A resposta do IPC quotations:shipping é inválida.')
      }
      return options
    },
    calculateMercadoLivreShipping: async (
      input: MercadoLivreShippingRequest
    ): Promise<MercadoLivreShippingQuote> => {
      const quote: unknown = await ipcRenderer.invoke('quotations:mercadolivre-shipping', input)
      if (!isMercadoLivreShippingQuote(quote)) {
        throw new Error('A resposta do IPC quotations:mercadolivre-shipping é inválida.')
      }
      return quote
    }
  },
  reports: {
    generate: async (input: GenerateProjectReportInput): Promise<string> => {
      const filePath: unknown = await ipcRenderer.invoke('reports:generate', input)
      if (typeof filePath !== 'string' || filePath.length === 0) {
        throw new Error('A resposta do IPC reports:generate tem um formato inválido.')
      }
      return filePath
    }
  },
  settings: {
    getStatus: async (): Promise<ApiSettingsStatus> => {
      const status: unknown = await ipcRenderer.invoke('settings:get-api-status')
      if (!isApiSettingsStatus(status)) {
        throw new Error('A resposta do IPC settings:get-api-status é inválida.')
      }
      return status
    },
    saveKeys: async (input: SaveApiKeysInput): Promise<ApiSettingsStatus> => {
      const status: unknown = await ipcRenderer.invoke('settings:save-api-keys', input)
      if (!isApiSettingsStatus(status)) {
        throw new Error('A resposta do IPC settings:save-api-keys é inválida.')
      }
      return status
    }
  }
}

function isApiSettingsStatus(value: unknown): value is ApiSettingsStatus {
  if (typeof value !== 'object' || value === null) return false
  const status = value as Record<string, unknown>
  return (
    isApiServiceStatus(status.serpApi) &&
    isApiServiceStatus(status.melhorEnvio) &&
    typeof (status.melhorEnvio as Record<string, unknown>).environment === 'string' &&
    isApiServiceStatus(status.mercadoLivre)
  )
}

function isApiServiceStatus(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const service = value as Record<string, unknown>
  return (
    typeof service.configured === 'boolean' &&
    (service.valid === null || typeof service.valid === 'boolean')
  )
}

function isQuotation(value: unknown): value is Quotation {
  if (typeof value !== 'object' || value === null) return false
  const quotation = value as Record<string, unknown>
  return (
    isPositiveId(quotation.id) &&
    isPositiveId(quotation.project_id) &&
    typeof quotation.product_name === 'string' &&
    typeof quotation.platform === 'string' &&
    typeof quotation.product_price === 'number' &&
    Number.isFinite(quotation.product_price) &&
    typeof quotation.shipping_cost === 'number' &&
    Number.isFinite(quotation.shipping_cost) &&
    typeof quotation.total_cost === 'number' &&
    Number.isFinite(quotation.total_cost) &&
    typeof quotation.delivery_cep === 'string' &&
    typeof quotation.url === 'string' &&
    (quotation.status === 'quoted' ||
      quotation.status === 'ordered' ||
      quotation.status === 'received') &&
    typeof quotation.created_at === 'string'
  )
}

function isProductSearchResult(value: unknown): value is ProductSearchResult {
  if (typeof value !== 'object' || value === null) return false
  const product = value as Record<string, unknown>
  return (
    typeof product.title === 'string' &&
    typeof product.price === 'number' &&
    Number.isFinite(product.price) &&
    typeof product.link === 'string' &&
    typeof product.store === 'string' &&
    (product.thumbnail === null || typeof product.thumbnail === 'string')
  )
}

function isShippingOption(value: unknown): value is ShippingOption {
  if (typeof value !== 'object' || value === null) return false
  const option = value as Record<string, unknown>
  return (
    typeof option.service_id === 'number' &&
    Number.isSafeInteger(option.service_id) &&
    typeof option.service_name === 'string' &&
    typeof option.carrier === 'string' &&
    typeof option.price === 'number' &&
    Number.isFinite(option.price) &&
    (option.delivery_days === null ||
      (typeof option.delivery_days === 'number' && Number.isFinite(option.delivery_days)))
  )
}

function isMercadoLivreShippingQuote(value: unknown): value is MercadoLivreShippingQuote {
  if (typeof value !== 'object' || value === null) return false
  const quote = value as Record<string, unknown>
  return (
    typeof quote.product_title === 'string' &&
    typeof quote.product_price === 'number' &&
    Number.isFinite(quote.product_price) &&
    isArrayOf(quote.options, isShippingOption)
  )
}

function isProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false

  const project = value as Record<string, unknown>
  return (
    typeof project.id === 'number' &&
    Number.isSafeInteger(project.id) &&
    project.id > 0 &&
    typeof project.name === 'string' &&
    typeof project.description === 'string' &&
    typeof project.status === 'string' &&
    typeof project.created_at === 'string' &&
    typeof project.updated_at === 'string'
  )
}

function isGlobalSearchResults(value: unknown): value is GlobalSearchResults {
  if (typeof value !== 'object' || value === null) return false
  const results = value as Record<string, unknown>
  return (
    Array.isArray(results.projects) &&
    results.projects.every(isProject) &&
    isArrayOf(results.documents, isGlobalSearchMatch) &&
    isArrayOf(results.expenses, isGlobalSearchMatch) &&
    isArrayOf(results.bureaucraticSteps, isGlobalSearchMatch) &&
    isArrayOf(results.meetings, isGlobalSearchMatch) &&
    isArrayOf(results.activities, isGlobalSearchMatch) &&
    isArrayOf(results.collaborators, isGlobalSearchMatch) &&
    isArrayOf(results.tasks, isGlobalSearchMatch) &&
    isArrayOf(results.events, isGlobalSearchMatch) &&
    isArrayOf(results.quotations, isGlobalSearchMatch) &&
    isArrayOf(results.references, isGlobalSearchMatch)
  )
}

function isGlobalSearchMatch(value: unknown): value is GlobalSearchResults['documents'][number] {
  if (typeof value !== 'object' || value === null) return false
  const match = value as Record<string, unknown>
  return (
    isPositiveId(match.id) &&
    typeof match.title === 'string' &&
    (match.subtitle === null || typeof match.subtitle === 'string') &&
    (match.collaboratorId === null || isPositiveId(match.collaboratorId)) &&
    (match.eventDate === null || typeof match.eventDate === 'string') &&
    isProject(match.project)
  )
}

function isCollaborator(value: unknown): value is Collaborator {
  if (typeof value !== 'object' || value === null) return false

  const collaborator = value as Record<string, unknown>
  return (
    typeof collaborator.id === 'number' &&
    Number.isSafeInteger(collaborator.id) &&
    collaborator.id > 0 &&
    typeof collaborator.name === 'string' &&
    typeof collaborator.email === 'string' &&
    typeof collaborator.role === 'string' &&
    typeof collaborator.default_hourly_rate === 'number' &&
    Number.isFinite(collaborator.default_hourly_rate) &&
    collaborator.default_hourly_rate >= 0 &&
    typeof collaborator.is_active === 'boolean'
  )
}

function isProjectCollaborator(value: unknown): value is ProjectCollaborator {
  if (typeof value !== 'object' || value === null) return false

  const collaborator = value as Record<string, unknown>
  return isCollaborator(value) && typeof collaborator.assigned_at === 'string'
}

function isMeetingReport(value: unknown): value is MeetingReport {
  if (typeof value !== 'object' || value === null) return false
  const report = value as Record<string, unknown>
  return (
    isPositiveId(report.id) &&
    isPositiveId(report.project_id) &&
    typeof report.meeting_date === 'string' &&
    (report.start_time === null || typeof report.start_time === 'string') &&
    (report.end_time === null || typeof report.end_time === 'string') &&
    typeof report.title === 'string' &&
    typeof report.report === 'string' &&
    typeof report.created_at === 'string' &&
    typeof report.updated_at === 'string'
  )
}

function isProjectEvent(value: unknown): value is ProjectEvent {
  if (typeof value !== 'object' || value === null) return false
  const event = value as Record<string, unknown>
  return (
    isPositiveId(event.id) &&
    isPositiveId(event.project_id) &&
    typeof event.title === 'string' &&
    typeof event.description === 'string' &&
    typeof event.event_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(event.event_date) &&
    typeof event.event_time === 'string' &&
    /^([01]\d|2[0-3]):([0-5]\d)$/.test(event.event_time) &&
    (event.event_type === 'reuniao' ||
      event.event_type === 'prazo' ||
      event.event_type === 'entrega') &&
    typeof event.created_at === 'string'
  )
}

function isDailyActivity(value: unknown): value is DailyActivity {
  if (typeof value !== 'object' || value === null) return false
  const activity = value as Record<string, unknown>
  return (
    isPositiveId(activity.id) &&
    isPositiveId(activity.project_id) &&
    (activity.collaborator_id === null || isPositiveId(activity.collaborator_id)) &&
    (activity.collaborator_name === null || typeof activity.collaborator_name === 'string') &&
    typeof activity.activity_date === 'string' &&
    (activity.start_time === null || typeof activity.start_time === 'string') &&
    (activity.end_time === null || typeof activity.end_time === 'string') &&
    typeof activity.title === 'string' &&
    typeof activity.description === 'string' &&
    typeof activity.hours_worked === 'number' &&
    Number.isFinite(activity.hours_worked) &&
    activity.hours_worked >= 0 &&
    typeof activity.hourly_rate_snapshot === 'number' &&
    Number.isFinite(activity.hourly_rate_snapshot) &&
    activity.hourly_rate_snapshot >= 0 &&
    typeof activity.total_payment === 'number' &&
    Number.isFinite(activity.total_payment) &&
    activity.total_payment >= 0 &&
    typeof activity.created_at === 'string' &&
    typeof activity.updated_at === 'string'
  )
}

function isDailyActivityImportResult(value: unknown): value is DailyActivityImportResult {
  if (typeof value !== 'object' || value === null) return false
  const result = value as Record<string, unknown>
  return (
    isArrayOf(result.created, isDailyActivity) &&
    typeof result.skipped_duplicates === 'number' &&
    Number.isSafeInteger(result.skipped_duplicates) &&
    result.skipped_duplicates >= 0
  )
}

function isProjectDocument(value: unknown): value is ProjectDocument {
  if (typeof value !== 'object' || value === null) return false
  const document = value as Record<string, unknown>
  return (
    isPositiveId(document.id) &&
    isPositiveId(document.project_id) &&
    (document.collaborator_id === null || isPositiveId(document.collaborator_id)) &&
    (document.collaborator_name === null || typeof document.collaborator_name === 'string') &&
    (document.daily_activity_id === null || isPositiveId(document.daily_activity_id)) &&
    (document.expense_id === null || isPositiveId(document.expense_id)) &&
    (document.correction_id === null || isPositiveId(document.correction_id)) &&
    typeof document.original_name === 'string' &&
    typeof document.mime_type === 'string' &&
    typeof document.file_size === 'number' &&
    Number.isSafeInteger(document.file_size) &&
    document.file_size >= 0 &&
    typeof document.uploaded_at === 'string'
  )
}

function isProjectExpense(value: unknown): value is ProjectExpense {
  if (typeof value !== 'object' || value === null) return false
  const expense = value as Record<string, unknown>
  return (
    isPositiveId(expense.id) &&
    isPositiveId(expense.project_id) &&
    typeof expense.expense_date === 'string' &&
    (expense.expense_type === 'supply' ||
      expense.expense_type === 'third_party' ||
      expense.expense_type === 'subscription' ||
      expense.expense_type === 'documentation') &&
    typeof expense.description === 'string' &&
    typeof expense.justification === 'string' &&
    typeof expense.amount === 'number' &&
    Number.isFinite(expense.amount) &&
    expense.amount >= 0 &&
    (expense.third_party_name === null || typeof expense.third_party_name === 'string') &&
    (expense.service_name === null || typeof expense.service_name === 'string') &&
    typeof expense.created_at === 'string' &&
    typeof expense.updated_at === 'string'
  )
}

function isCollaboratorTask(value: unknown): value is CollaboratorTask {
  if (typeof value !== 'object' || value === null) return false
  const task = value as Record<string, unknown>
  return (
    isPositiveId(task.id) &&
    isPositiveId(task.project_id) &&
    isPositiveId(task.collaborator_id) &&
    typeof task.title === 'string' &&
    typeof task.description === 'string' &&
    typeof task.due_date === 'string' &&
    (task.status === 'pending' || task.status === 'in_progress' || task.status === 'completed') &&
    typeof task.created_at === 'string' &&
    typeof task.updated_at === 'string'
  )
}

function isArrayOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(isItem)
}

function isProjectReferenceCategory(value: unknown): value is ProjectReferenceCategory {
  return value === 'burocratico' || value === 'desenvolvimento' || value === 'design'
}

/** Legacy rows may arrive without a category; they fall back to development. */
function withDefaultReferenceCategory(reference: ProjectReference): ProjectReference {
  return isProjectReferenceCategory(reference.category)
    ? reference
    : { ...reference, category: 'desenvolvimento' }
}

function isProjectReference(value: unknown): value is ProjectReference {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return (
    isPositiveId(r.id) &&
    isPositiveId(r.project_id) &&
    (r.kind === 'document' || r.kind === 'link') &&
    (r.category === undefined || r.category === null || typeof r.category === 'string') &&
    typeof r.title === 'string' &&
    typeof r.description === 'string' &&
    (r.url === null || typeof r.url === 'string') &&
    (r.original_name === null || typeof r.original_name === 'string') &&
    (r.mime_type === null || typeof r.mime_type === 'string') &&
    (r.file_size === null ||
      (typeof r.file_size === 'number' && Number.isSafeInteger(r.file_size) && r.file_size >= 0)) &&
    typeof r.created_at === 'string'
  )
}

function isBureaucraticStep(value: unknown): value is BureaucraticStep {
  if (typeof value !== 'object' || value === null) return false
  const step = value as Record<string, unknown>
  return (
    isPositiveId(step.id) &&
    isPositiveId(step.project_id) &&
    typeof step.title === 'string' &&
    typeof step.description === 'string' &&
    (step.status === 'pending' || step.status === 'in_progress' || step.status === 'completed') &&
    (step.due_date === null || typeof step.due_date === 'string') &&
    typeof step.created_at === 'string' &&
    typeof step.updated_at === 'string'
  )
}
function isCorrectionRecord(value: unknown): value is CorrectionRecord {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    isPositiveId(record.id) &&
    isPositiveId(record.project_id) &&
    typeof record.correction_date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(record.correction_date) &&
    (record.correction_time === null || typeof record.correction_time === 'string') &&
    (record.stage === 'identificada' ||
      record.stage === 'em_correcao' ||
      record.stage === 'validada' ||
      record.stage === 'concluida') &&
    typeof record.title === 'string' &&
    typeof record.description === 'string' &&
    typeof record.created_at === 'string' &&
    typeof record.updated_at === 'string'
  )
}
function isPositiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

// Expose only the typed, guarded API bridge to the renderer.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.api = api
}
