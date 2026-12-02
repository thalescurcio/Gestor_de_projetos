import { useEffect, useState } from 'react'
import type { Project } from '../../../shared/project'

interface UseProjectsResult {
  projects: Project[]
  isLoading: boolean
  error: string | null
}

export function useProjects(): UseProjectsResult {
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoading, setIsLoading] = useState(true)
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

  return { projects, isLoading, error }
}
