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
  projects: {
    list: () => Promise<Project[]>
    create: (input: CreateProjectInput) => Promise<Project>
    update: (input: UpdateProjectInput) => Promise<Project>
  }
}
