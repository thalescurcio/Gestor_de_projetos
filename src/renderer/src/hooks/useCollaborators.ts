import { useEffect, useState } from 'react'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../shared/collaborator'

interface UseCollaboratorsResult {
  collaborators: Collaborator[]
  isLoading: boolean
  isSaving: boolean
  error: string | null
  createCollaborator: (input: CreateCollaboratorInput) => Promise<void>
  updateCollaborator: (input: UpdateCollaboratorInput) => Promise<void>
}

function sortCollaborators(collaborators: Collaborator[]): Collaborator[] {
  return [...collaborators].sort(
    (first, second) =>
      first.name.localeCompare(second.name, 'pt-BR', { sensitivity: 'base' }) ||
      first.id - second.id
  )
}

export function useCollaborators(): UseCollaboratorsResult {
  const [collaborators, setCollaborators] = useState<Collaborator[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isActive = true

    window.api.collaborators
      .list()
      .then((loadedCollaborators) => {
        if (isActive) setCollaborators(sortCollaborators(loadedCollaborators))
      })
      .catch((cause: unknown) => {
        if (!isActive) return
        setError(
          cause instanceof Error
            ? cause.message
            : 'Ocorreu um erro inesperado ao consultar os colaboradores.'
        )
      })
      .finally(() => {
        if (isActive) setIsLoading(false)
      })

    return () => {
      isActive = false
    }
  }, [])

  async function createCollaborator(input: CreateCollaboratorInput): Promise<void> {
    setIsSaving(true)
    setError(null)

    try {
      const createdCollaborator = await window.api.collaborators.create(input)
      setCollaborators((current) =>
        sortCollaborators([
          ...current.filter((collaborator) => collaborator.id !== createdCollaborator.id),
          createdCollaborator
        ])
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function updateCollaborator(input: UpdateCollaboratorInput): Promise<void> {
    setIsSaving(true)
    setError(null)

    try {
      const updatedCollaborator = await window.api.collaborators.update(input)
      setCollaborators((current) =>
        sortCollaborators(
          current.map((collaborator) =>
            collaborator.id === updatedCollaborator.id ? updatedCollaborator : collaborator
          )
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  return {
    collaborators,
    isLoading,
    isSaving,
    error,
    createCollaborator,
    updateCollaborator
  }
}
