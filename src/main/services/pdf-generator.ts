import { createWriteStream } from 'node:fs'
import { unlink } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { app } from 'electron'
import PDFDocument from 'pdfkit'
import { join } from 'node:path'
import type { ProjectReportData } from '../../shared/project-report'

const pageMargin = 46
const footerSpace = 32
const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})
const hoursFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
const generatedAtFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'long',
  timeStyle: 'short'
})

export async function generateProjectReport(
  projectName: string,
  projectData: ProjectReportData
): Promise<string> {
  const fileName = `Relatorio_${sanitizeProjectName(projectName)}_${formatReportFileTimestamp(new Date())}.pdf`
  const filePath = join(app.getPath('documents'), fileName)
  const document = new PDFDocument({
    size: 'A4',
    margin: pageMargin,
    bufferPages: true,
    info: {
      Title: `Relatório do projeto ${projectName}`,
      Subject: 'Resumo completo do projeto'
    }
  })
  const writePromise = pipeline(document, createWriteStream(filePath))

  try {
    renderReport(document, projectName, projectData)
    addPageFooters(document)
    document.end()
    await writePromise
  } catch (cause) {
    document.destroy(cause instanceof Error ? cause : new Error(String(cause)))
    await writePromise.catch(() => undefined)
    await unlink(filePath).catch(() => undefined)
    throw cause
  }

  return filePath
}

function renderReport(
  document: PDFKit.PDFDocument,
  projectName: string,
  projectData: ProjectReportData
): void {
  const contentWidth = document.page.width - pageMargin * 2
  let y = pageMargin

  document
    .font('Helvetica-Bold')
    .fontSize(22)
    .fillColor('#17283f')
    .text(projectName, pageMargin, y, { width: contentWidth })
  y += document.heightOfString(projectName, { width: contentWidth }) + 7

  document
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#52657d')
    .text(`Relatório gerado em ${generatedAtFormatter.format(new Date())}`, pageMargin, y)
  y += 24

  document
    .moveTo(pageMargin, y)
    .lineTo(document.page.width - pageMargin, y)
    .lineWidth(1)
    .strokeColor('#dce4ed')
    .stroke()
  y += 18

  document
    .font('Helvetica-Bold')
    .fontSize(14)
    .fillColor('#17283f')
    .text('Resumo financeiro', pageMargin, y)
  y += 22

  const cardGap = 12
  const cardWidth = (contentWidth - cardGap * 2) / 3
  const cardHeight = 68
  const financialCards = [
    {
      label: 'Investimento total',
      value: projectData.totals.totalInvestment,
      background: '#eaf6ef',
      border: '#b6dfc7',
      color: '#17653d'
    },
    {
      label: 'Gastos',
      value: projectData.totals.totalExpenses,
      background: '#f7f9fc',
      border: '#dce4ed',
      color: '#17283f'
    },
    {
      label: 'Mão de obra',
      value: projectData.totals.laborCost,
      background: '#edf5fd',
      border: '#bfd7f0',
      color: '#205b91'
    }
  ]

  financialCards.forEach((card, index) => {
    const x = pageMargin + index * (cardWidth + cardGap)
    document.roundedRect(x, y, cardWidth, cardHeight, 7).fillAndStroke(card.background, card.border)
    document
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(card.color)
      .text(card.label, x + 11, y + 11, { width: cardWidth - 22 })
    document
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor(card.color)
      .text(currencyFormatter.format(card.value), x + 11, y + 34, {
        width: cardWidth - 22,
        lineBreak: false
      })
  })
  y += cardHeight + 22

  const expenseWidths = [76, contentWidth - 76 - 104, 104]
  y = drawTable(
    document,
    projectName,
    'Despesas',
    ['Data', 'Descrição', 'Valor'],
    projectData.expenses.map((expense) => [
      formatReportDate(expense.expense_date),
      expense.description,
      currencyFormatter.format(expense.amount)
    ]),
    expenseWidths,
    y
  )

  const activityWidths = [70, 100, 95, contentWidth - 70 - 100 - 95 - 62 - 78, 62, 78]
  y = drawTable(
    document,
    projectName,
    'Atividades',
    ['Data', 'Colaborador', 'Título', 'Atividade', 'Horas', 'Valor'],
    projectData.activities.map((activity) => [
      activity.start_time && activity.end_time
        ? `${formatReportDate(activity.activity_date)} (${activity.start_time}–${activity.end_time})`
        : formatReportDate(activity.activity_date),
      activity.collaborator_name ?? 'Projeto',
      activity.title,
      activity.description,
      `${hoursFormatter.format(activity.hours_worked)} h`,
      currencyFormatter.format(activity.total_payment)
    ]),
    activityWidths,
    y
  )

  y = drawTable(
    document,
    projectName,
    'Equipe',
    ['Colaborador', 'Horas', 'Valor'],
    projectData.team.map((member) => [
      member.collaborator_name,
      `${hoursFormatter.format(member.hours_worked)} h`,
      currencyFormatter.format(member.total_payment)
    ]),
    [contentWidth - 86 - 104, 86, 104],
    y
  )

  y = drawTable(
    document,
    projectName,
    'Eventos',
    ['Data', 'Assunto', 'Relatório'],
    projectData.meetings.map((meeting) => [
      meeting.start_time && meeting.end_time
        ? `${formatReportDate(meeting.meeting_date)} (${meeting.start_time}–${meeting.end_time})`
        : formatReportDate(meeting.meeting_date),
      meeting.title,
      meeting.report
    ]),
    [76, 150, contentWidth - 76 - 150],
    y
  )

  y = drawTable(
    document,
    projectName,
    'Correções do programa',
    ['Data/hora', 'Título', 'Etapa', 'Correção'],
    projectData.corrections.map((correction) => [
      correction.correction_time
        ? `${formatReportDate(correction.correction_date)} (${correction.correction_time})`
        : formatReportDate(correction.correction_date),
      correction.title,
      labelOrValue(correctionStageLabels, correction.stage),
      correction.description
    ]),
    [96, 140, 84, contentWidth - 96 - 140 - 84],
    y
  )

  y = drawTable(
    document,
    projectName,
    'Tarefas',
    ['Colaborador', 'Tarefa', 'Prazo', 'Status'],
    projectData.tasks.map((task) => [
      task.collaborator_name ?? 'Projeto',
      task.title,
      formatReportDate(task.due_date),
      labelOrValue(taskStatusLabels, task.status)
    ]),
    [140, contentWidth - 140 - 76 - 90, 76, 90],
    y
  )

  y = drawTable(
    document,
    projectName,
    'Agenda',
    ['Data', 'Hora', 'Evento', 'Tipo'],
    projectData.events.map((event) => [
      formatReportDate(event.event_date),
      event.event_time,
      event.title,
      labelOrValue(eventTypeLabels, event.event_type)
    ]),
    [76, 52, contentWidth - 76 - 52 - 90, 90],
    y
  )

  y = drawTable(
    document,
    projectName,
    'Etapas burocráticas',
    ['Etapa', 'Status', 'Prazo'],
    projectData.bureaucraticSteps.map((step) => [
      step.title,
      labelOrValue(taskStatusLabels, step.status),
      step.due_date ? formatReportDate(step.due_date) : '—'
    ]),
    [contentWidth - 110 - 90, 110, 90],
    y
  )

  y = drawTable(
    document,
    projectName,
    'Cotações de peças',
    ['Produto', 'Loja', 'Total', 'Status'],
    projectData.quotations.map((quotation) => [
      quotation.product_name,
      quotation.platform,
      currencyFormatter.format(quotation.total_cost),
      labelOrValue(quotationStatusLabels, quotation.status)
    ]),
    [contentWidth - 140 - 104 - 84, 140, 104, 84],
    y
  )

  drawTable(
    document,
    projectName,
    'Documentos e links',
    ['Título', 'Categoria', 'Tipo', 'Adicionado em'],
    projectData.references.map((reference) => [
      reference.description ? `${reference.title} — ${reference.description}` : reference.title,
      labelOrValue(referenceCategoryLabels, reference.category),
      reference.kind === 'link' ? 'Link' : 'Documento',
      formatReportDate(reference.created_at.slice(0, 10))
    ]),
    [contentWidth - 120 - 90 - 92, 120, 90, 92],
    y
  )
}

const referenceCategoryLabels: Record<string, string> = {
  burocratico: 'Documentação burocrática',
  desenvolvimento: 'Desenvolvimento',
  design: 'Design'
}

const correctionStageLabels: Record<string, string> = {
  identificada: 'Identificada',
  em_correcao: 'Em correção',
  validada: 'Validada',
  concluida: 'Concluída'
}

const taskStatusLabels: Record<string, string> = {
  pending: 'Pendente',
  in_progress: 'Em andamento',
  completed: 'Concluída'
}

const eventTypeLabels: Record<string, string> = {
  reuniao: 'Evento',
  prazo: 'Prazo',
  entrega: 'Entrega'
}

const quotationStatusLabels: Record<string, string> = {
  quoted: 'Cotada',
  ordered: 'Pedida',
  received: 'Recebida'
}

function labelOrValue(labels: Record<string, string>, value: string): string {
  return labels[value] ?? value
}

function drawTable(
  document: PDFKit.PDFDocument,
  projectName: string,
  title: string,
  headings: string[],
  rows: string[][],
  columnWidths: number[],
  startY: number
): number {
  const tableWidth = columnWidths.reduce((total, width) => total + width, 0)
  let y = startY

  if (y + 64 > getContentBottom(document)) {
    document.addPage()
    y = drawContinuationHeading(document, projectName, title)
  }

  document.font('Helvetica-Bold').fontSize(14).fillColor('#17283f').text(title, pageMargin, y)
  y += 22
  y = drawTableHeadings(document, headings, columnWidths, tableWidth, y)

  if (rows.length === 0) {
    document.font('Helvetica').fontSize(9).fillColor('#52657d')
    document.text(`Nenhum registro de ${title.toLowerCase()} encontrado.`, pageMargin + 8, y + 9)
    return y + 34
  }

  rows.forEach((row, rowIndex) => {
    document.font('Helvetica').fontSize(9)
    const rowHeight =
      Math.max(
        22,
        ...row.map((cell, cellIndex) =>
          document.heightOfString(cell, { width: columnWidths[cellIndex] - 16 })
        )
      ) + 12

    if (y + rowHeight > getContentBottom(document)) {
      document.addPage()
      y = drawContinuationHeading(document, projectName, title)
      y = drawTableHeadings(document, headings, columnWidths, tableWidth, y)
    }

    document
      .rect(pageMargin, y, tableWidth, rowHeight)
      .fill(rowIndex % 2 === 0 ? '#ffffff' : '#f7f9fc')
    document.font('Helvetica').fontSize(9).fillColor('#26384d')
    let x = pageMargin
    row.forEach((cell, cellIndex) => {
      document.text(cell, x + 8, y + 6, {
        width: columnWidths[cellIndex] - 16,
        height: rowHeight - 10
      })
      x += columnWidths[cellIndex]
    })
    document
      .moveTo(pageMargin, y + rowHeight)
      .lineTo(pageMargin + tableWidth, y + rowHeight)
      .lineWidth(0.5)
      .strokeColor('#dce4ed')
      .stroke()
    y += rowHeight
  })

  return y + 18
}

function drawTableHeadings(
  document: PDFKit.PDFDocument,
  headings: string[],
  columnWidths: number[],
  tableWidth: number,
  y: number
): number {
  const headingHeight = 25
  document.rect(pageMargin, y, tableWidth, headingHeight).fill('#e8f1fb')
  document.font('Helvetica-Bold').fontSize(9).fillColor('#205b91')
  let x = pageMargin
  headings.forEach((heading, index) => {
    document.text(heading, x + 8, y + 8, { width: columnWidths[index] - 16 })
    x += columnWidths[index]
  })
  return y + headingHeight
}

function drawContinuationHeading(
  document: PDFKit.PDFDocument,
  projectName: string,
  sectionTitle: string
): number {
  document.font('Helvetica-Bold').fontSize(10).fillColor('#52657d')
  document.text(projectName, pageMargin, pageMargin, {
    width: document.page.width - pageMargin * 2
  })
  document
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#718198')
    .text(`${sectionTitle} — continuação`, pageMargin, pageMargin + 15)
  return pageMargin + 34
}

function addPageFooters(document: PDFKit.PDFDocument): void {
  const pageRange = document.bufferedPageRange()
  for (let pageIndex = 0; pageIndex < pageRange.count; pageIndex += 1) {
    document.switchToPage(pageRange.start + pageIndex)
    document
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#718198')
      .text(
        `Página ${pageIndex + 1} de ${pageRange.count}`,
        pageMargin,
        document.page.height - pageMargin - 16,
        {
          width: document.page.width - pageMargin * 2,
          align: 'right'
        }
      )
  }
}

function getContentBottom(document: PDFKit.PDFDocument): number {
  return document.page.height - pageMargin - footerSpace
}

function formatReportDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

function formatReportFileTimestamp(date: Date): string {
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}_${pad(date.getMilliseconds(), 3)}`
}

function sanitizeProjectName(projectName: string): string {
  const safeName = Array.from(projectName.normalize('NFKC').trim(), (character) =>
    character.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(character) ? '_' : character
  )
    .join('')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/[. ]+$/g, '')
    .slice(0, 120)
    .replace(/[. ]+$/g, '')

  if (!safeName) throw new Error('O nome do projeto não pode ser usado no nome do arquivo.')
  return safeName
}
