import Papa from 'papaparse'
import type { ColumnType } from '../types/schema'

export interface ColumnDraft {
  name: string
  inferredType: ColumnType
  sampleValues: string[]
  uniqueRatio: number // unique / total
  nullRatio: number
}

export function parseCSV(raw: string): ColumnDraft[] {
  const result = Papa.parse<Record<string, string>>(raw.trim(), {
    header: true,
    skipEmptyLines: true,
    preview: 50,
  })

  if (!result.data.length || !result.meta.fields?.length) return []

  const fields = result.meta.fields!
  const rows = result.data as Record<string, string>[]

  return fields.map((field) => {
    const values = rows.map((r) => r[field] ?? '').filter((v) => v !== '')
    const nullRatio = 1 - values.length / rows.length
    const unique = new Set(values)
    const uniqueRatio = values.length > 0 ? unique.size / values.length : 0

    return {
      name: field,
      inferredType: inferType(field, values),
      sampleValues: [...unique].slice(0, 5),
      uniqueRatio,
      nullRatio,
    }
  })
}

function inferType(name: string, values: string[]): ColumnType {
  const lower = name.toLowerCase()

  // Date signals from name
  if (/date|time|year|month|day|quarter|week|timestamp/.test(lower)) {
    return 'date'
  }

  if (!values.length) return 'varchar'

  // Check if values are boolean
  const boolSet = new Set(['true', 'false', '0', '1', 'yes', 'no', 't', 'f'])
  const allBool = values.every((v) => boolSet.has(v.toLowerCase()))
  if (allBool) return 'boolean'

  // Check if values are numeric
  const numericCount = values.filter((v) => !isNaN(Number(v)) && v.trim() !== '').length
  const numericRatio = numericCount / values.length

  if (numericRatio > 0.8) {
    const hasDecimal = values.some((v) => v.includes('.'))
    // If name suggests it's an ID, still integer
    return hasDecimal && !/id|key/.test(lower) ? 'decimal' : 'integer'
  }

  // Check if values look like dates
  const dateCount = values.filter((v) => !isNaN(Date.parse(v))).length
  if (dateCount / values.length > 0.7) return 'timestamp'

  return 'varchar'
}
