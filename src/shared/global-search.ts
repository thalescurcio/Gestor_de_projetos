import type { Project } from './project'

export interface GlobalSearchMatch {
  id: number
  title: string
  project: Project
}

export interface GlobalSearchResults {
  projects: Project[]
  documents: GlobalSearchMatch[]
  expenses: GlobalSearchMatch[]
  bureaucraticSteps: GlobalSearchMatch[]
}
