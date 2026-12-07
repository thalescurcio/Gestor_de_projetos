import { copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const rendererPublicDir = resolve('node_modules/.cache/gestor-projetos-public')
const tesseractCoreDir = resolve('node_modules/tesseract.js-core')
const tesseractLstmCoreFiles = ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm']

const rendererAssets = [
  [
    resolve('node_modules/tesseract.js/dist/worker.min.js'),
    resolve(rendererPublicDir, 'ocr/worker.min.js')
  ],
  [
    resolve('node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz'),
    resolve(rendererPublicDir, 'ocr/lang/por.traineddata.gz')
  ],
  ...tesseractLstmCoreFiles.map((fileName) => [
    resolve(tesseractCoreDir, fileName),
    resolve(rendererPublicDir, 'ocr/core', fileName)
  ])
]

rmSync(rendererPublicDir, { recursive: true, force: true })
for (const [source, destination] of rendererAssets) {
  mkdirSync(dirname(destination), { recursive: true })
  copyFileSync(source, destination)
}

export default defineConfig({
  main: {},
  preload: {
    build: {
      // Sandboxed preloads cannot require packages from node_modules;
      // bundle @electron-toolkit/preload into the preload output instead.
      externalizeDeps: false
    }
  },
  renderer: {
    publicDir: rendererPublicDir,
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()]
  }
})
