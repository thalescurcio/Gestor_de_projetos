import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type { AppApi, CreateProjectInput, Project, UpdateProjectInput } from '../shared/project'

// Custom APIs for renderer
const api: AppApi = {
  projects: {
    list: async (): Promise<Project[]> => {
      const projects: unknown = await ipcRenderer.invoke('projects:list')

      if (!Array.isArray(projects) || !projects.every(isProject)) {
        throw new Error('A resposta do IPC projects:list tem um formato inválido.')
      }

      return projects
    },
    create: async (input: CreateProjectInput): Promise<Project> => {
      const project: unknown = await ipcRenderer.invoke('projects:create', input)

      if (!isProject(project)) {
        throw new Error('A resposta do IPC projects:create tem um formato inválido.')
      }

      return project
    },
    update: async (input: UpdateProjectInput): Promise<Project> => {
      const project: unknown = await ipcRenderer.invoke('projects:update', input)

      if (!isProject(project)) {
        throw new Error('A resposta do IPC projects:update tem um formato inválido.')
      }

      return project
    }
  }
}

function isProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false

  const project = value as Record<string, unknown>
  return (
    typeof project.id === 'number' &&
    Number.isSafeInteger(project.id) &&
    project.id > 0 &&
    typeof project.name === 'string' &&
    typeof project.description === 'string' &&
    typeof project.status === 'string' &&
    typeof project.created_at === 'string' &&
    typeof project.updated_at === 'string'
  )
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
