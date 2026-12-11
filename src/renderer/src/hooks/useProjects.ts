import { useEffect, useState } from 'react'
import type { CreateProjectInput, Project, UpdateProjectInput } from '../../../shared/project'

interface UseProjectsResult {
  projects: Project[]
  isLoading: boolean
  isSaving: boolean
  error: string | null
  reloadProjects: () => void
  createProject: (input: CreateProjectInput) => Promise<void>
  updateProject: (input: UpdateProjectInput) => Promise<void>
  deleteProject: (id: number) => Promise<void>
}

export function useProjects(): UseProjectsResult {
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let isActive = true

    window.api.projects
      .list()
      .then((loadedProjects) => {
        if (isActive) setProjects(loadedProjects)
      })
      .catch((cause: unknown) => {
        if (!isActive) return
        setError(
          cause instanceof Error
            ? cause.message
            : 'Ocorreu um erro inesperado ao consultar o banco de dados.'
        )
      })
      .finally(() => {
        if (isActive) setIsLoading(false)
      })

    return () => {
      isActive = false
    }
  }, [loadAttempt])

  function reloadProjects(): void {
    setError(null)
    setIsLoading(true)
    setLoadAttempt((attempt) => attempt + 1)
  }

  async function createProject(input: CreateProjectInput): Promise<void> {
    setIsSaving(true)

    try {
      const createdProject = await window.api.projects.create(input)
      setProjects((currentProjects) =>
        [
          ...currentProjects.filter((project) => project.id !== createdProject.id),
          createdProject
        ].sort(
          (first, second) =>
            second.created_at.localeCompare(first.created_at) || second.id - first.id
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function updateProject(input: UpdateProjectInput): Promise<void> {
    setIsSaving(true)

    try {
      const updatedProject = await window.api.projects.update(input)
      setProjects((currentProjects) =>
        currentProjects
          .map((project) => (project.id === updatedProject.id ? updatedProject : project))
          .sort(
            (first, second) =>
              second.created_at.localeCompare(first.created_at) || second.id - first.id
          )
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteProject(id: number): Promise<void> {
    await window.api.projects.delete(id)
    setProjects((currentProjects) => currentProjects.filter((project) => project.id !== id))
  }

  return {
    projects,
    isLoading,
    isSaving,
    error,
    reloadProjects,
    createProject,
    updateProject,
    deleteProject
  }
}
