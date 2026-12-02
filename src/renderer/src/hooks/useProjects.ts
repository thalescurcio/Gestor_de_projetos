import { useEffect, useState } from 'react'
import type { CreateProjectInput, Project, UpdateProjectInput } from '../../../shared/project'

interface UseProjectsResult {
  projects: Project[]
  isLoading: boolean
  isCreating: boolean
  error: string | null
  createProject: (input: CreateProjectInput) => Promise<void>
  updateProject: (input: UpdateProjectInput) => Promise<void>
}

export function useProjects(): UseProjectsResult {
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
  }, [])

  async function createProject(input: CreateProjectInput): Promise<void> {
    setIsCreating(true)
    setError(null)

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
      setIsCreating(false)
    }
  }

  async function updateProject(input: UpdateProjectInput): Promise<void> {
    setIsCreating(true)
    setError(null)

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
      setIsCreating(false)
    }
  }

  return { projects, isLoading, isCreating, error, createProject, updateProject }
}
