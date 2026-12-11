import { useRef, useState } from 'react'
import type { Project } from '../../../shared/project'
import { useProjectWorkspace } from '../hooks/useProjectWorkspace'
import { formatProjectStatus } from '../utils/formatters'
import { DailyLogTab } from './project-workspace/DailyLogTab'
import { MeetingReportsTab } from './project-workspace/MeetingReportsTab'
import { ProjectDashboardTab } from './project-workspace/ProjectDashboardTab'
import { ProjectExpensesTab } from './project-workspace/ProjectExpensesTab'
import { ProjectAgendaTab } from './project-workspace/ProjectAgendaTab'
import { PartQuotationsTab } from './project-workspace/PartQuotationsTab'
import { ProjectDocumentsTab } from './project-workspace/ProjectDocumentsTab'
import { ProjectBureaucracyTab } from './project-workspace/ProjectBureaucracyTab'
import { ProjectTeamTab } from './project-workspace/ProjectTeamTab'
import type { ProductSearchResult } from '../../../shared/quotation'

export type ProjectWorkspaceTab =
  | 'dashboard'
  | 'team'
  | 'meetings'
  | 'agenda'
  | 'daily-log'
  | 'expenses'
  | 'documents'
  | 'bureaucracy'
  | 'quotations'

interface ProjectWorkspaceProps {
  project: Project
  activeTab: ProjectWorkspaceTab
  onTabChange: (tab: ProjectWorkspaceTab) => void
  onBack: () => void
}

const tabs: { id: ProjectWorkspaceTab; label: string }[] = [
  { id: 'dashboard', label: 'Resumo' },
  { id: 'team', label: 'Equipe' },
  { id: 'meetings', label: 'Reuniões' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'daily-log', label: 'Diário' },
  { id: 'expenses', label: 'Despesas' },
  { id: 'documents', label: 'Documentos' },
  { id: 'bureaucracy', label: 'Burocrático' },
  { id: 'quotations', label: 'Cotações de Peças' }
]

export function ProjectWorkspace({
  project,
  activeTab,
  onTabChange,
  onBack
}: ProjectWorkspaceProps): React.JSX.Element {
  const [selectedProductDraft, setSelectedProductDraft] = useState<ProductSearchResult | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const workspace = useProjectWorkspace(project.id)

  function handleTabsKeyDown(event: React.KeyboardEvent<HTMLElement>): void {
    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab)
    let nextIndex: number
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = tabs.length - 1
    else return

    event.preventDefault()
    const nextTab = tabs[nextIndex]
    onTabChange(nextTab.id)
    tabRefs.current[nextIndex]?.focus()
  }

  function openProductInExpenses(product: ProductSearchResult): void {
    setSelectedProductDraft(product)
    onTabChange('expenses')
  }

  return (
    <section className="workspace">
      <header className="workspace-heading">
        <div>
          <button className="workspace-back-button" type="button" onClick={onBack}>
            Voltar aos projetos
          </button>
          <h2>{project.name}</h2>
          {project.description && <p>{project.description}</p>}
        </div>
        <span className="status-value">{formatProjectStatus(project.status)}</span>
      </header>

      <nav
        className="workspace-tabs"
        role="tablist"
        aria-label={`Seções do projeto ${project.name}`}
        onKeyDown={handleTabsKeyDown}
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(element) => {
              tabRefs.current[index] = element
            }}
            id={`workspace-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`workspace-panel-${activeTab}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => onTabChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {workspace.isLoading ? (
        <section className="projects-panel" aria-live="polite">
          <p className="notice" role="status">
            Carregando dados do projeto...
          </p>
        </section>
      ) : workspace.error ? (
        <section className="projects-panel">
          <p className="notice error-notice" role="alert">
            Não foi possível carregar os dados deste projeto: {workspace.error}
          </p>
          <div className="workspace-form-actions">
            <button className="secondary-button" type="button" onClick={workspace.retryLoad}>
              Tentar novamente
            </button>
          </div>
        </section>
      ) : (
        <div
          role="tabpanel"
          id={`workspace-panel-${activeTab}`}
          aria-labelledby={`workspace-tab-${activeTab}`}
        >
          {workspace.loadWarnings.length > 0 && (
            <p className="notice" role="alert">
              Não foi possível carregar: {workspace.loadWarnings.join(', ')}. As demais seções estão
              disponíveis.{' '}
              <button
                className="secondary-button"
                type="button"
                onClick={workspace.retryLoad}
                disabled={workspace.isLoading}
              >
                Tentar novamente
              </button>
            </p>
          )}
          {activeTab === 'dashboard' && (
            <ProjectDashboardTab
              projectName={project.name}
              expenses={workspace.expenses}
              activities={workspace.activities}
              team={workspace.team}
            />
          )}
          {activeTab === 'team' && (
            <ProjectTeamTab
              projectId={project.id}
              team={workspace.team}
              availableCollaborators={workspace.availableCollaborators}
              activities={workspace.activities}
              tasks={workspace.tasks}
              isSaving={workspace.isSaving}
              onAssign={workspace.assignCollaborator}
              onCreateCollaborator={workspace.createCollaborator}
              onUpdateCollaborator={workspace.updateCollaborator}
              onCreateActivity={workspace.createActivity}
              onImportActivities={workspace.importActivities}
              onUpdateActivity={workspace.updateActivity}
              onDeleteActivity={workspace.deleteActivity}
              onCreateTask={workspace.createTask}
              onUpdateTask={workspace.updateTask}
              onDeleteTask={workspace.deleteTask}
              onRemove={workspace.removeCollaborator}
            />
          )}
          {activeTab === 'meetings' && (
            <MeetingReportsTab
              reports={workspace.meetings}
              projectId={project.id}
              isSaving={workspace.isSaving}
              onSave={(input) =>
                'id' in input ? workspace.updateMeeting(input) : workspace.createMeeting(input)
              }
              onDelete={workspace.deleteMeeting}
            />
          )}
          {activeTab === 'agenda' && (
            <ProjectAgendaTab
              projectId={project.id}
              events={workspace.events}
              isSaving={workspace.isSaving}
              onCreate={workspace.createProjectEvent}
              onDelete={workspace.deleteProjectEvent}
            />
          )}
          {activeTab === 'daily-log' && (
            <DailyLogTab
              projectId={project.id}
              team={workspace.team}
              activities={workspace.activities}
              documents={workspace.documents}
              isSaving={workspace.isSaving}
              isUploading={workspace.isUploading}
              onSave={(input) =>
                'id' in input ? workspace.updateActivity(input) : workspace.createActivity(input)
              }
              onDeleteActivity={workspace.deleteActivity}
              onUploadDocument={workspace.uploadDocument}
              onOpenDocument={workspace.openDocument}
              onDeleteDocument={workspace.deleteDocument}
            />
          )}
          <div hidden={activeTab !== 'expenses'}>
            <ProjectExpensesTab
              expenses={workspace.expenses}
              projectId={project.id}
              isSaving={workspace.isSaving}
              key={
                selectedProductDraft
                  ? `${selectedProductDraft.link}:${selectedProductDraft.price}`
                  : 'expenses'
              }
              selectedProductDraft={selectedProductDraft}
              onProductDraftDismiss={() => setSelectedProductDraft(null)}
              onUploadDocument={workspace.uploadDocument}
              onAttachDocument={workspace.attachDocument}
              onDeleteDocument={workspace.deleteDocument}
              onSave={(input) =>
                'id' in input ? workspace.updateExpense(input) : workspace.createExpense(input)
              }
              onDeleteExpense={workspace.deleteExpense}
            />
          </div>
          {activeTab === 'documents' && (
            <ProjectDocumentsTab
              projectId={project.id}
              references={workspace.references}
              onAttachDocument={workspace.attachReferenceDocument}
              onAddLink={workspace.addReferenceLink}
              onDelete={workspace.deleteReference}
              onOpen={workspace.openReference}
            />
          )}
          {activeTab === 'bureaucracy' && (
            <ProjectBureaucracyTab
              projectId={project.id}
              steps={workspace.bureaucraticSteps}
              isSaving={workspace.isSaving}
              onCreate={workspace.createBureaucraticStep}
              onUpdate={workspace.updateBureaucraticStep}
              onDelete={workspace.deleteBureaucraticStep}
            />
          )}
          {activeTab === 'quotations' && (
            <PartQuotationsTab projectId={project.id} onProductSelected={openProductInExpenses} />
          )}
        </div>
      )}
    </section>
  )
}
