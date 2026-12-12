import type { Collaborator, CreateCollaboratorInput, UpdateCollaboratorInput } from './collaborator'
import type { ProjectWorkspaceApi } from './project-workspace'
import type { GenerateProjectReportInput } from './project-report'
import type { QuotationsApi } from './quotation'
import type { GlobalSearchResults } from './global-search'
import type { SettingsApi } from './settings'

export interface Project {
  id: number
  name: string
  description: string
  status: string
  created_at: string
  updated_at: string
}

export type ProjectStatus = 'Ativo' | 'Pausado' | 'Concluído'

export interface CreateProjectInput {
  name: string
  description: string
  status: ProjectStatus
}

export interface UpdateProjectInput extends CreateProjectInput {
  id: number
}

export interface AppApi {
  getPathForFile: (file: File) => string
  backupDatabase: () => Promise<boolean>
  globalSearch: (term: string) => Promise<GlobalSearchResults>
  projects: {
    list: () => Promise<Project[]>
    create: (input: CreateProjectInput) => Promise<Project>
    update: (input: UpdateProjectInput) => Promise<Project>
    delete: (id: number) => Promise<void>
  }
  restoreDatabase: () => Promise<boolean>
  collaborators: {
    list: () => Promise<Collaborator[]>
    create: (input: CreateCollaboratorInput) => Promise<Collaborator>
    update: (input: UpdateCollaboratorInput) => Promise<Collaborator>
  }
  projectWorkspace: ProjectWorkspaceApi
  quotations: QuotationsApi
  reports: {
    generate: (input: GenerateProjectReportInput) => Promise<string>
  }
  settings: SettingsApi
}
