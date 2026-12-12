import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  CreateQuotationInput,
  MercadoLivreShippingRequest,
  Quotation,
  QuotationStatus,
  UpdateQuotationInput
} from '../../shared/quotation'
import { assertProjectExists } from '../db/assertions'
import { calculateMercadoLivreShipping, searchMercadoLivreProduct } from '../services/mercadolivre'
import { calculateShippingRates } from '../services/melhor-envio'
import { searchProducts } from '../services/serpapi'
import { normalizeCep, requireCep, validateShippingRequest } from '../utils/shipping-validation'
import { asRecord, parseHttpUrl, requireId, roundCurrency } from '../utils/validation'

interface ValidatedCreateQuotationInput extends CreateQuotationInput {
  total_cost: number
}

export function registerQuotationsHandlers(database: Database.Database): void {
  ipcMain.handle('quotations:list', (_event, projectId: unknown): Quotation[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], Quotation>(
        `SELECT id, project_id, product_name, platform, product_price, shipping_cost,
                total_cost, delivery_cep, url, status, created_at
         FROM quotations
         WHERE project_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 2000`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('quotations:create', (_event, value: unknown): Quotation => {
    const input = validateCreateQuotationInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string, number, number, number, string, string], Quotation>(
        `INSERT INTO quotations (
           project_id, product_name, platform, product_price, shipping_cost,
           total_cost, delivery_cep, url
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, project_id, product_name, platform, product_price, shipping_cost,
                   total_cost, delivery_cep, url, status, created_at`
      )
      .get(
        input.project_id,
        input.product_name,
        input.platform,
        input.product_price,
        input.shipping_cost,
        input.total_cost,
        normalizeCep(input.delivery_cep),
        input.url
      )

    if (!result) throw new Error('Não foi possível recuperar a cotação criada.')
    return result
  })

  ipcMain.handle('quotations:update', (_event, value: unknown): Quotation => {
    const input = validateUpdateQuotationInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<
        [string, string, number, number, number, string, string, QuotationStatus, number, number],
        Quotation
      >(
        `UPDATE quotations
         SET product_name = ?, platform = ?, product_price = ?, shipping_cost = ?,
             total_cost = ?, delivery_cep = ?, url = ?, status = ?
         WHERE id = ? AND project_id = ?
         RETURNING id, project_id, product_name, platform, product_price, shipping_cost,
                   total_cost, delivery_cep, url, status, created_at`
      )
      .get(
        input.product_name,
        input.platform,
        input.product_price,
        input.shipping_cost,
        input.total_cost,
        normalizeCep(input.delivery_cep),
        input.url,
        input.status,
        input.id,
        input.project_id
      )

    if (!result) throw new Error('A cotação não foi encontrada neste projeto.')
    return result
  })

  ipcMain.handle('quotations:delete', (_event, value: unknown): void => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados da cotação são inválidos.')

    const id = requireId(input.id, 'cotação')
    const projectId = requireId(input.project_id, 'projeto')
    const result = database
      .prepare<[number, number]>('DELETE FROM quotations WHERE id = ? AND project_id = ?')
      .run(id, projectId)

    if (result.changes === 0) throw new Error('A cotação não foi encontrada neste projeto.')
  })

  ipcMain.handle('quotations:search', (_event, value: unknown) => {
    if (typeof value !== 'string' || value.trim().length < 2 || value.trim().length > 150) {
      throw new Error('Informe um produto com 2 a 150 caracteres.')
    }

    return searchProducts(value.trim())
  })

  ipcMain.handle('quotations:mercadolivre-product', (_event, value: unknown) => {
    return searchMercadoLivreProduct(requireHttpUrl(value))
  })

  ipcMain.handle('quotations:shipping', (_event, value: unknown) => {
    const input = validateShippingRequest(value)
    return calculateShippingRates(input)
  })

  ipcMain.handle('quotations:mercadolivre-shipping', (_event, value: unknown) => {
    const input = validateMercadoLivreShippingRequest(value)
    return calculateMercadoLivreShipping(input)
  })
}

function validateCreateQuotationInput(value: unknown): ValidatedCreateQuotationInput {
  const input = asRecord(value)
  if (!input) throw new Error('Os dados da cotação são inválidos.')

  const projectId = requireId(input.project_id, 'projeto')
  const productName = requireText(input.product_name, 'produto', 300)
  const platform = requireText(input.platform, 'loja', 120)
  const productPrice = requireAmount(input.product_price, 'preço do produto')
  const shippingCost = requireAmount(input.shipping_cost, 'valor do frete')
  const deliveryCep = requireCep(input.delivery_cep)
  const url = requireHttpUrl(input.url)
  const roundedProductPrice = roundCurrency(productPrice)
  const roundedShippingCost = roundCurrency(shippingCost)
  const totalCost = roundCurrency(roundedProductPrice + roundedShippingCost)

  return {
    project_id: projectId,
    product_name: productName,
    platform,
    product_price: roundedProductPrice,
    shipping_cost: roundedShippingCost,
    total_cost: totalCost,
    delivery_cep: deliveryCep,
    url
  }
}

interface ValidatedUpdateQuotationInput extends UpdateQuotationInput {
  total_cost: number
}

function validateUpdateQuotationInput(value: unknown): ValidatedUpdateQuotationInput {
  const input = asRecord(value)
  if (!input) throw new Error('Os dados da cotação são inválidos.')

  const id = requireId(input.id, 'cotação')
  const projectId = requireId(input.project_id, 'projeto')
  if (!isQuotationStatus(input.status)) {
    throw new Error('O status da cotação é inválido.')
  }
  const productPrice = roundCurrency(requireAmount(input.product_price, 'preço do produto'))
  const shippingCost = roundCurrency(requireAmount(input.shipping_cost, 'valor do frete'))

  return {
    id,
    project_id: projectId,
    product_name: requireText(input.product_name, 'produto', 300),
    platform: requireText(input.platform, 'loja', 120),
    product_price: productPrice,
    shipping_cost: shippingCost,
    total_cost: roundCurrency(productPrice + shippingCost),
    delivery_cep: requireCep(input.delivery_cep),
    url: requireHttpUrl(input.url),
    status: input.status
  }
}

function isQuotationStatus(value: unknown): value is QuotationStatus {
  return value === 'quoted' || value === 'ordered' || value === 'received'
}

function validateMercadoLivreShippingRequest(value: unknown): MercadoLivreShippingRequest {
  const input = asRecord(value)
  if (!input) throw new Error('Os dados para cálculo do frete são inválidos.')

  return {
    url: requireHttpUrl(input.url),
    delivery_cep: requireCep(input.delivery_cep)
  }
}

function requireText(value: unknown, label: string, maximumLength: number): string {
  if (typeof value !== 'string') throw new Error(`Informe o nome de ${label}.`)
  const normalized = value.trim()
  if (normalized.length === 0 || normalized.length > maximumLength) {
    throw new Error(`O campo ${label} deve ter de 1 a ${maximumLength} caracteres.`)
  }
  return normalized
}

function requireAmount(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`O ${label} deve ser um valor igual ou maior que zero.`)
  }
  return value
}

function requireHttpUrl(value: unknown): string {
  const safeUrl = parseHttpUrl(value)
  if (!safeUrl) {
    throw new Error('O link do produto precisa ser uma URL HTTP ou HTTPS válida.')
  }
  return safeUrl
}
