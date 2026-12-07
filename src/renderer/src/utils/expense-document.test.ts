import { describe, expect, it } from 'vitest'
import {
  normalizeDateToken,
  parseExpenseDocumentText,
  parseMoneyToken,
  validateExpenseDocumentFile
} from './expense-document'

const boletoText = [
  'BANCO DO BRASIL',
  '23793.38128 60007.827136 95000.063305 9 99190000012345',
  'Beneficiário: PAPELARIA CENTRAL LTDA',
  'CNPJ: 12.345.678/0001-90',
  'Agência/Código do beneficiário',
  '2379-1 / 00012345-6',
  'Nosso número',
  '123456789',
  'Valor do Documento R$ 1.234,56',
  'Data de Vencimento 15/12/2026',
  '(-) Desconto/Abatimento',
  'R$ 0,00',
  '(+) Mora/Multa',
  'R$ 12,35',
  '(=) Valor Cobrado',
  'R$ 1.246,91'
].join('\n')

const danfeText = [
  'DANFE',
  'NOTA FISCAL ELETRÔNICA',
  'Emitente: COMPONENTES ELETRONICOS SA',
  'Data de Emissão: 02/12/2026',
  'VALOR TOTAL DA NF',
  'R$ 850,00',
  'Subtotal R$ 800,00',
  'Frete R$ 50,00'
].join('\n')

const nfeXml = `<?xml version="1.0"?>
<NFe><infNFe>
<emit><xNome>FORNECEDOR DE TESTE LTDA</xNome></emit>
<ide><dEmi>2026-12-03</dEmi></ide>
<total><ICMSTot><vNF>4321.09</vNF></ICMSTot></total>
</infNFe></NFe>`

describe('parseExpenseDocumentText amounts', () => {
  it('reads the boleto amount preferring Valor do Documento over Valor Cobrado', () => {
    expect(parseExpenseDocumentText(boletoText).amount).toBe(1234.56)
  })

  it('reads the labeled total from a DANFE', () => {
    expect(parseExpenseDocumentText(danfeText).amount).toBe(850)
  })

  it('reads vNF from an NF-e XML', () => {
    expect(parseExpenseDocumentText(nfeXml).amount).toBe(4321.09)
  })

  it('falls back to R$ amounts ignoring partial-value lines like subtotal', () => {
    const text = 'Recibo\nSubtotal R$ 900,00\nValor pago R$ 450,00'
    expect(parseExpenseDocumentText(text).amount).toBe(450)
  })

  it('returns null when no amount is present', () => {
    expect(parseExpenseDocumentText('Documento sem valores').amount).toBeNull()
  })
})

describe('parseExpenseDocumentText dates', () => {
  it('prefers the due date of a boleto', () => {
    expect(parseExpenseDocumentText(boletoText).date).toBe('2026-12-15')
  })

  it('reads the issue date of a DANFE', () => {
    expect(parseExpenseDocumentText(danfeText).date).toBe('2026-12-02')
  })

  it('reads dEmi from an NF-e XML', () => {
    expect(parseExpenseDocumentText(nfeXml).date).toBe('2026-12-03')
  })

  it('reads a written-out pt-BR date', () => {
    const text = 'Vencimento: 7 de dezembro de 2026\nValor total: R$ 10,00'
    expect(parseExpenseDocumentText(text).date).toBe('2026-12-07')
  })

  it('rejects impossible dates', () => {
    expect(normalizeDateToken('31/02/2026')).toBeNull()
    expect(normalizeDateToken('2026-13-01')).toBeNull()
  })
})

describe('parseExpenseDocumentText payee and kind', () => {
  it('extracts the boleto beneficiary without the CNPJ', () => {
    const parsed = parseExpenseDocumentText(boletoText)
    expect(parsed.payee).toBe('PAPELARIA CENTRAL LTDA')
    expect(parsed.kind).toBe('boleto')
  })

  it('extracts the DANFE issuer', () => {
    const parsed = parseExpenseDocumentText(danfeText)
    expect(parsed.payee).toBe('COMPONENTES ELETRONICOS SA')
    expect(parsed.kind).toBe('nota')
  })

  it('extracts the emitter from xNome in NF-e XML', () => {
    const parsed = parseExpenseDocumentText(nfeXml)
    expect(parsed.payee).toBe('FORNECEDOR DE TESTE LTDA')
    expect(parsed.kind).toBe('nota')
  })
})

describe('parseMoneyToken', () => {
  it('parses pt-BR and plain formats', () => {
    expect(parseMoneyToken('1.234,56')).toBe(1234.56)
    expect(parseMoneyToken('850,00')).toBe(850)
    expect(parseMoneyToken('850.00')).toBe(850)
    expect(parseMoneyToken('1.234')).toBe(1234)
    expect(parseMoneyToken('0,00')).toBeNull()
    expect(parseMoneyToken('abc')).toBeNull()
  })
})

describe('validateExpenseDocumentFile', () => {
  it('accepts supported formats up to 50 MB', () => {
    expect(validateExpenseDocumentFile(new File(['x'], 'boleto.pdf'))).toBeNull()
    expect(validateExpenseDocumentFile(new File(['<nfe/>'], 'nota.xml'))).toBeNull()
  })

  it('rejects unsupported formats and oversized files', () => {
    expect(validateExpenseDocumentFile(new File(['x'], 'malware.exe'))).toContain('não permitido')
    const large = new File(['x'], 'grande.pdf')
    Object.defineProperty(large, 'size', { value: 51 * 1024 * 1024 })
    expect(validateExpenseDocumentFile(large)).toContain('50 MB')
  })
})
