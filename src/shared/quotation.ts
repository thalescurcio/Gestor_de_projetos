export interface ProductSearchResult {
  title: string
  price: number
  link: string
  store: string
  thumbnail: string | null
}

export interface ShippingRequest {
  origin_cep: string
  delivery_cep: string
  product_price: number
  package_width_cm: number
  package_height_cm: number
  package_length_cm: number
  package_weight_kg: number
}

export interface MercadoLivreShippingRequest {
  url: string
  delivery_cep: string
}

export interface MercadoLivreShippingQuote {
  product_title: string
  product_price: number
  options: ShippingOption[]
}

export interface ShippingOption {
  service_id: number
  service_name: string
  carrier: string
  price: number
  delivery_days: number | null
}

export type QuotationStatus = 'quoted' | 'ordered' | 'received'

export interface Quotation {
  id: number
  project_id: number
  product_name: string
  platform: string
  product_price: number
  shipping_cost: number
  total_cost: number
  delivery_cep: string
  url: string
  status: QuotationStatus
  created_at: string
}

export interface CreateQuotationInput {
  project_id: number
  product_name: string
  platform: string
  product_price: number
  shipping_cost: number
  delivery_cep: string
  url: string
}

export interface DeleteQuotationInput {
  id: number
  project_id: number
}

export interface UpdateQuotationInput {
  id: number
  project_id: number
  product_name: string
  platform: string
  product_price: number
  shipping_cost: number
  delivery_cep: string
  url: string
  status: QuotationStatus
}

export interface QuotationsApi {
  list: (projectId: number) => Promise<Quotation[]>
  create: (input: CreateQuotationInput) => Promise<Quotation>
  update: (input: UpdateQuotationInput) => Promise<Quotation>
  delete: (input: DeleteQuotationInput) => Promise<void>
  searchProducts: (query: string) => Promise<ProductSearchResult[]>
  lookupMercadoLivreProduct: (url: string) => Promise<ProductSearchResult>
  calculateShipping: (input: ShippingRequest) => Promise<ShippingOption[]>
  calculateMercadoLivreShipping: (
    input: MercadoLivreShippingRequest
  ) => Promise<MercadoLivreShippingQuote>
}
