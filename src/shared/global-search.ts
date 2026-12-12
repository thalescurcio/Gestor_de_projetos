import type { Project } from './project'

export interface GlobalSearchMatch {
  id: number
  title: string
  subtitle: string | null
  collaboratorId: number | null
  eventDate: string | null
  project: Project
}

export interface GlobalSearchResults {
  projects: Project[]
  documents: GlobalSearchMatch[]
  expenses: GlobalSearchMatch[]
  bureaucraticSteps: GlobalSearchMatch[]
  meetings: GlobalSearchMatch[]
  activities: GlobalSearchMatch[]
  collaborators: GlobalSearchMatch[]
  tasks: GlobalSearchMatch[]
  events: GlobalSearchMatch[]
  quotations: GlobalSearchMatch[]
  references: GlobalSearchMatch[]
}
