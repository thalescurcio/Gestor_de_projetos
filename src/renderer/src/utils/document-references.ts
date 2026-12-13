import type { ProjectReference, ProjectReferenceCategory } from '../../../shared/project-workspace'

export const projectReferenceCategoryLabels: Record<ProjectReferenceCategory, string> = {
  burocratico: 'Documentação burocrática',
  desenvolvimento: 'Desenvolvimento',
  design: 'Design'
}

export const projectReferenceCategories = Object.keys(
  projectReferenceCategoryLabels
) as ProjectReferenceCategory[]

export const defaultProjectReferenceCategory: ProjectReferenceCategory = 'desenvolvimento'

/** Falls back to the default category for legacy rows without a valid category. */
export function normalizeProjectReferenceCategory(
  value: string | null | undefined
): ProjectReferenceCategory {
  return projectReferenceCategories.includes(value as ProjectReferenceCategory)
    ? (value as ProjectReferenceCategory)
    : defaultProjectReferenceCategory
}

export interface ReferenceCategoryGroup {
  category: ProjectReferenceCategory
  label: string
  references: ProjectReference[]
}

/** Groups references by category, in burocratico/desenvolvimento/design order. */
export function groupReferencesByCategory(
  references: ProjectReference[]
): ReferenceCategoryGroup[] {
  return projectReferenceCategories
    .map((category) => ({
      category,
      label: projectReferenceCategoryLabels[category],
      references: references.filter(
        (reference) => normalizeProjectReferenceCategory(reference.category) === category
      )
    }))
    .filter((group) => group.references.length > 0)
}
