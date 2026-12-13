import { describe, expect, it } from 'vitest'
import type { ProjectReference, ProjectReferenceCategory } from '../../../shared/project-workspace'
import { groupReferencesByCategory } from './document-references'

function makeReference(overrides: Partial<ProjectReference>): ProjectReference {
  return {
    id: 1,
    project_id: 1,
    kind: 'document',
    category: 'desenvolvimento',
    title: 'Documento',
    description: '',
    url: null,
    original_name: 'arquivo.pdf',
    mime_type: 'application/pdf',
    file_size: 42,
    created_at: '2026-01-10 09:00:00',
    ...overrides
  }
}

describe('groupReferencesByCategory', () => {
  it('separates references into bureaucratic, development and design groups in order', () => {
    const references: ProjectReference[] = [
      makeReference({ id: 1, category: 'design' }),
      makeReference({ id: 2, category: 'burocratico' }),
      makeReference({ id: 3, category: 'desenvolvimento' }),
      makeReference({ id: 4, category: 'burocratico' })
    ]

    const groups = groupReferencesByCategory(references)

    expect(groups.map((group) => group.category)).toEqual([
      'burocratico',
      'desenvolvimento',
      'design'
    ] satisfies ProjectReferenceCategory[])
    expect(groups[0]?.references.map((reference) => reference.id)).toEqual([2, 4])
    expect(groups[0]?.label).toBe('Documentação burocrática')
  })

  it('does not hide legacy references with a missing or invalid category', () => {
    const legacy = {
      ...makeReference({ id: 7 }),
      category: undefined
    } as unknown as ProjectReference
    const invalid = {
      ...makeReference({ id: 8 }),
      category: 'outra'
    } as unknown as ProjectReference

    const groups = groupReferencesByCategory([legacy, invalid])

    expect(groups).toHaveLength(1)
    expect(groups[0]?.category).toBe('desenvolvimento')
    expect(groups[0]?.references.map((reference) => reference.id)).toEqual([7, 8])
  })

  it('omits empty categories and returns no groups for an empty list', () => {
    expect(groupReferencesByCategory([])).toEqual([])
    const groups = groupReferencesByCategory([makeReference({ id: 9, category: 'design' })])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.category).toBe('design')
  })
})
