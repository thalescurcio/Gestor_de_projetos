import { useEffect, useMemo, useState } from 'react'
import type { GlobalSearchMatch, GlobalSearchResults } from '../../../shared/global-search'
import type { Project } from '../../../shared/project'
import { getErrorMessage } from '../utils/formatters'
import type { ProjectWorkspaceTab } from './ProjectWorkspace'

export type GlobalSearchKind =
  | 'project'
  | 'document'
  | 'expense'
  | 'bureaucraticStep'
  | 'meeting'
  | 'activity'
  | 'collaborator'
  | 'task'
  | 'event'
  | 'quotation'
  | 'reference'

export interface GlobalSearchNavigation {
  project: Project
  tab: ProjectWorkspaceTab
  kind: GlobalSearchKind
  highlightId: number | null
  collaboratorId: number | null
  eventDate: string | null
}

interface GlobalSearchProps {
  onNavigate: (navigation: GlobalSearchNavigation) => void
}

interface SearchOption {
  id: string
  title: string
  subtitle: string
  project: Project
  tab: ProjectWorkspaceTab
  kind: GlobalSearchKind
  highlightId: number | null
  collaboratorId: number | null
  eventDate: string | null
  optionIndex: number
  domId: string
}

interface SearchGroup {
  label: string
  options: SearchOption[]
}

export function GlobalSearch({ onNavigate }: GlobalSearchProps): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [results, setResults] = useState<GlobalSearchResults | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1)

  useEffect(() => {
    let isCurrentRequest = true
    const searchTerm = query.trim()

    if (searchTerm.length < 2) return
    const timeoutId = window.setTimeout(() => {
      void window.api
        .globalSearch(searchTerm)
        .then((searchResults) => {
          if (isCurrentRequest) setResults(searchResults)
        })
        .catch((cause: unknown) => {
          if (isCurrentRequest) {
            setError(getErrorMessage(cause, 'Não foi possível realizar a busca.'))
          }
        })
        .finally(() => {
          if (isCurrentRequest) setIsSearching(false)
        })
    }, 300)

    return () => {
      isCurrentRequest = false
      window.clearTimeout(timeoutId)
    }
  }, [query])

  const groups = useMemo((): SearchGroup[] => {
    if (!results) return []

    let nextOptionIndex = 0
    const createOptions = (
      items: Array<{
        id: number
        title: string
        subtitle?: string | null
        project: Project
        tab: ProjectWorkspaceTab
        kind: GlobalSearchKind
        highlightId?: number | null
        collaboratorId?: number | null
        eventDate?: string | null
      }>,
      category: string
    ): SearchOption[] =>
      items.map((item) => {
        const optionIndex = nextOptionIndex++
        return {
          id: `${category}-${item.id}`,
          title: item.title,
          subtitle: item.subtitle ?? item.project.name,
          project: item.project,
          tab: item.tab,
          kind: item.kind,
          highlightId: item.highlightId ?? null,
          collaboratorId: item.collaboratorId ?? null,
          eventDate: item.eventDate ?? null,
          optionIndex,
          domId: `global-search-option-${optionIndex}`
        }
      })

    const projectOptions = results.projects.map((project) => ({
      id: project.id,
      title: project.name,
      subtitle: project.description || 'Abrir resumo do projeto',
      project,
      tab: 'dashboard' as const,
      kind: 'project' as const
    }))

    const matchOptions = (
      matches: GlobalSearchMatch[],
      tab: ProjectWorkspaceTab,
      kind: GlobalSearchKind,
      highlight: boolean
    ): Array<
      GlobalSearchMatch & {
        tab: ProjectWorkspaceTab
        kind: GlobalSearchKind
        highlightId: number | null
      }
    > =>
      matches.map((match) => ({
        ...match,
        tab,
        kind,
        highlightId: highlight ? match.id : null
      }))

    return [
      { label: 'Projetos', options: createOptions(projectOptions, 'project') },
      {
        label: 'Documentos',
        options: createOptions(
          matchOptions(results.documents, 'daily-log', 'document', true),
          'document'
        )
      },
      {
        label: 'Despesas',
        options: createOptions(
          matchOptions(results.expenses, 'expenses', 'expense', true),
          'expense'
        )
      },
      {
        label: 'Checklist burocrático',
        options: createOptions(
          matchOptions(results.bureaucraticSteps, 'bureaucracy', 'bureaucraticStep', true),
          'bureaucratic-step'
        )
      },
      {
        label: 'Reuniões',
        options: createOptions(
          matchOptions(results.meetings, 'meetings', 'meeting', true),
          'meeting'
        )
      },
      {
        label: 'Atividades',
        options: createOptions(
          matchOptions(results.activities, 'daily-log', 'activity', true),
          'activity'
        )
      },
      {
        label: 'Colaboradores',
        options: createOptions(
          results.collaborators.map((match) => ({
            ...match,
            tab: 'team' as const,
            kind: 'collaborator' as const,
            highlightId: null,
            collaboratorId: match.collaboratorId ?? match.id
          })),
          'collaborator'
        )
      },
      {
        label: 'Tarefas',
        options: createOptions(
          results.tasks.map((match) => ({
            ...match,
            tab: 'team' as const,
            kind: 'task' as const,
            highlightId: match.id
          })),
          'task'
        )
      },
      {
        label: 'Agenda',
        options: createOptions(matchOptions(results.events, 'agenda', 'event', true), 'event')
      },
      {
        label: 'Cotações',
        options: createOptions(
          matchOptions(results.quotations, 'quotations', 'quotation', true),
          'quotation'
        )
      },
      {
        label: 'Links e referências',
        options: createOptions(
          matchOptions(results.references, 'documents', 'reference', true),
          'reference'
        )
      }
    ].filter((group) => group.options.length > 0)
  }, [results])

  const options = groups.flatMap((group) => group.options)
  const hasResults = options.length > 0
  const isDropdownVisible = isOpen && query.trim().length >= 2
  const activeOption = options[activeOptionIndex]

  function handleSelect(option: SearchOption): void {
    onNavigate({
      project: option.project,
      tab: option.tab,
      kind: option.kind,
      highlightId: option.highlightId,
      collaboratorId: option.collaboratorId,
      eventDate: option.eventDate
    })
    setQuery('')
    setResults(null)
    setIsSearching(false)
    setIsOpen(false)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape') {
      setIsOpen(false)
      setActiveOptionIndex(-1)
      return
    }

    if (event.key === 'ArrowDown' && options.length > 0) {
      event.preventDefault()
      setIsOpen(true)
      setActiveOptionIndex((current) => (current + 1) % options.length)
      return
    }

    if (event.key === 'ArrowUp' && options.length > 0) {
      event.preventDefault()
      setActiveOptionIndex((current) => (current <= 0 ? options.length - 1 : current - 1))
      return
    }

    if (event.key === 'Enter' && activeOption) {
      event.preventDefault()
      handleSelect(activeOption)
    }
  }

  return (
    <div
      className="global-search"
      onBlur={(event) => {
        const nextTarget = event.relatedTarget
        if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return
        setIsOpen(false)
      }}
    >
      <label className="global-search-field">
        <span className="visually-hidden">Buscar globalmente</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.8" cy="10.8" r="6.8" />
          <path d="m16 16 4.5 4.5" />
        </svg>
        <input
          type="search"
          value={query}
          placeholder="Buscar em tudo: projetos, atividades, despesas, eventos..."
          maxLength={100}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isDropdownVisible}
          aria-controls={isDropdownVisible ? 'global-search-results' : undefined}
          aria-activedescendant={activeOption?.domId}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            const value = event.target.value
            setQuery(value)
            setIsOpen(true)
            setIsSearching(value.trim().length >= 2)
            setResults(null)
            setError(null)
            setActiveOptionIndex(-1)
          }}
          onKeyDown={handleKeyDown}
        />
        {isSearching && (
          <span className="global-search-loading" aria-hidden="true">
            Buscando...
          </span>
        )}
      </label>

      {isDropdownVisible && (
        <div id="global-search-results" className="global-search-dropdown">
          {error ? (
            <p className="global-search-message error-notice" role="alert">
              {error}
            </p>
          ) : isSearching ? (
            <p className="global-search-message" role="status">
              Buscando resultados...
            </p>
          ) : !hasResults ? (
            <p className="global-search-message" role="status">
              Nenhum resultado. Tente outro termo.
            </p>
          ) : (
            <div className="global-search-results" role="listbox" aria-label="Resultados da busca">
              {groups.map((group) => (
                <section key={group.label} role="group" aria-label={group.label}>
                  <h2>{group.label}</h2>
                  {group.options.map((option) => (
                    <button
                      key={option.id}
                      id={option.domId}
                      className="global-search-option"
                      type="button"
                      role="option"
                      aria-selected={option.optionIndex === activeOptionIndex}
                      tabIndex={-1}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveOptionIndex(option.optionIndex)}
                      onClick={() => handleSelect(option)}
                    >
                      <span className="global-search-option-title" title={option.title}>
                        {option.title}
                      </span>
                      <span
                        className="global-search-option-subtitle"
                        title={option.subtitle ?? undefined}
                      >
                        {option.subtitle}
                      </span>
                    </button>
                  ))}
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
