import { useState } from 'react'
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
  const workspace = useProjectWorkspace(project.id)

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

      <nav className="workspace-tabs" aria-label={`Seções do projeto ${project.name}`}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeTab === tab.id}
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
        </section>
      ) : (
        <>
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
              onCreateActivity={workspace.createActivity}
              onImportActivities={workspace.importActivities}
              onUpdateActivity={workspace.updateActivity}
              onCreateTask={workspace.createTask}
              onUpdateTask={workspace.updateTask}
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
              onUploadDocument={workspace.uploadDocument}
              onOpenDocument={workspace.openDocument}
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
        </>
      )}
    </section>
  )
}
