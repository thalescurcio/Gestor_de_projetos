import { app, shell, BrowserWindow } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'path'
import { pathToFileURL } from 'node:url'
import dotenv from 'dotenv'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { initializeDatabase } from './db/database'
import { registerBackupHandlers, runAutomaticBackup } from './ipc/backup'
import { registerCollaboratorsHandlers } from './ipc/collaborators'
import { registerGlobalSearchHandlers } from './ipc/global-search'
import { registerProjectDocumentHandlers } from './ipc/project-documents'
import { registerProjectWorkspaceHandlers } from './ipc/project-workspace'
import { registerProjectsHandlers } from './ipc/projects'
import { registerQuotationsHandlers } from './ipc/quotations'
import { registerReportsHandlers } from './ipc/reports'
import { getEnvFilePath, registerSettingsHandlers } from './ipc/settings'
import { parseHttpUrl } from './utils/validation'

interface WindowState {
  width?: number
  height?: number
  x?: number
  y?: number
}

function loadWindowState(): WindowState {
  try {
    const parsed: unknown = JSON.parse(
      readFileSync(join(app.getPath('userData'), 'window-state.json'), 'utf-8')
    )
    if (typeof parsed !== 'object' || parsed === null) return {}
    const state = parsed as Record<string, unknown>
    const readNumber = (value: unknown): number | undefined =>
      typeof value === 'number' && Number.isFinite(value) ? value : undefined
    return {
      width: readNumber(state.width),
      height: readNumber(state.height),
      x: readNumber(state.x),
      y: readNumber(state.y)
    }
  } catch {
    return {}
  }
}

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  const savedState = loadWindowState()
  const window = new BrowserWindow({
    width: savedState.width !== undefined ? Math.max(800, savedState.width) : 900,
    height: savedState.height !== undefined ? Math.max(560, savedState.height) : 670,
    ...(savedState.x !== undefined && savedState.y !== undefined
      ? { x: savedState.x, y: savedState.y }
      : {}),
    minWidth: 800,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true
    }
  })
  mainWindow = window

  let saveTimer: NodeJS.Timeout | undefined
  const persistWindowState = (): void => {
    try {
      writeFileSync(
        join(app.getPath('userData'), 'window-state.json'),
        JSON.stringify(window.getNormalBounds()),
        'utf-8'
      )
    } catch (error) {
      console.error('Não foi possível salvar o tamanho e posição da janela:', error)
    }
  }
  const scheduleWindowStateSave = (): void => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(persistWindowState, 250)
  }
  window.on('resize', scheduleWindowStateSave)
  window.on('move', scheduleWindowStateSave)
  window.on('close', () => {
    if (saveTimer) clearTimeout(saveTimer)
    persistWindowState()
  })
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  window.on('ready-to-show', () => {
    window.show()
  })

  window.webContents.setWindowOpenHandler((details) => {
    const safeUrl = parseHttpUrl(details.url)
    if (safeUrl) {
      void shell.openExternal(safeUrl)
    }
    return { action: 'deny' }
  })

  const rendererFileUrl = pathToFileURL(join(__dirname, '../renderer/index.html')).href

  window.webContents.on('will-navigate', (event, targetUrl) => {
    const devServerUrl = process.env['ELECTRON_RENDERER_URL']
    const isAllowedDevNavigation =
      is.dev && devServerUrl !== undefined && targetUrl.startsWith(devServerUrl)
    const isExactRendererFile = targetUrl === rendererFileUrl

    if (!isAllowedDevNavigation && !isExactRendererFile) {
      event.preventDefault()
    }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  const gotSingleInstanceLock = app.requestSingleInstanceLock()
  if (!gotSingleInstanceLock) {
    app.quit()
    return
  }

  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })

  dotenv.config({ path: getEnvFilePath() })

  // Set app user model id for windows
  electronApp.setAppUserModelId('com.gestorprojetos.app')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const database = initializeDatabase()
  registerBackupHandlers(database)
  registerGlobalSearchHandlers(database)
  registerProjectsHandlers(database)
  registerCollaboratorsHandlers(database)
  registerProjectWorkspaceHandlers(database)
  registerProjectDocumentHandlers(database)
  registerQuotationsHandlers(database)
  registerReportsHandlers(database)
  registerSettingsHandlers()
  app.on('before-quit', () => database.close())

  createWindow()

  void runAutomaticBackup(database, app.getPath('userData')).catch((error: unknown) => {
    console.error('Falha no backup automático:', error)
  })

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
