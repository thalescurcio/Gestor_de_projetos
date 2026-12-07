import type { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createWorker, OEM } from 'tesseract.js'
import type { Worker } from 'tesseract.js'

export type OcrProgress = (message: string) => void

type PdfDocument = Awaited<ReturnType<typeof getDocument>['promise']>

/**
 * Creates a Portuguese OCR worker using the bundled tesseract assets
 * (see electron.vite.config.ts). The caller is responsible for
 * terminating the worker.
 */
export async function createOcrWorker(onProgress?: OcrProgress): Promise<Worker> {
  const workerBaseUrl = new URL('./ocr/', window.location.href)
  return createWorker('por', OEM.LSTM_ONLY, {
    workerPath: new URL('worker.min.js', workerBaseUrl).toString(),
    corePath: new URL('core/tesseract-core-simd-lstm.wasm.js', workerBaseUrl).toString(),
    langPath: new URL('lang/', workerBaseUrl).toString(),
    workerBlobURL: false,
    gzip: true,
    logger: ({ status, progress }) => {
      if (status === 'recognizing text' && Number.isFinite(progress) && onProgress) {
        onProgress(`Reconhecendo texto: ${Math.round(progress * 100)}%.`)
      }
    }
  })
}

/** Renders each PDF page to a canvas and OCRs it, returning one text block per page. */
export async function recognizePdfPages(
  document: PdfDocument,
  onProgress: OcrProgress,
  maximumPages: number
): Promise<string[]> {
  const worker = await createOcrWorker(onProgress)
  try {
    const pages: string[] = []
    const lastPage = Math.min(document.numPages, maximumPages)
    for (let pageNumber = 1; pageNumber <= lastPage; pageNumber += 1) {
      onProgress(`Aplicando OCR: página ${pageNumber} de ${document.numPages}.`)
      const page = await document.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 2 })
      const canvas = window.document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Não foi possível preparar a página do PDF para OCR.')

      try {
        await page.render({ canvas, canvasContext: context, viewport }).promise
        const result = await worker.recognize(canvas)
        pages.push(result.data.text)
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    }
    return pages
  } finally {
    await worker.terminate()
  }
}
