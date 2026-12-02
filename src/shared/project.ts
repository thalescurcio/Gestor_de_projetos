export interface Project {
  id: number
  name: string
  description: string
  status: string
  created_at: string
  updated_at: string
}

export interface AppApi {
  projects: {
    list: () => Promise<Project[]>
  }
}
