import { v4 as uuid } from 'uuid'
import type { Table, Column, Relationship, ColumnType } from '../types/schema'
import type { ColumnDraft } from './csvParser'
import { explainTable, explainColumn } from './kimballExplainer'

export interface SuggestedSchema {
  tables: Table[]
  relationships: Relationship[]
}

// ─── CSV-based inference ──────────────────────────────────────────────────────

export function inferFromColumns(
  rawColumns: ColumnDraft[],
  sourceLabel: string
): SuggestedSchema {
  const tables: Table[] = []
  const relationships: Relationship[] = []

  // Classify each column
  const dateColumns = rawColumns.filter((c) => c.inferredType === 'date' || c.inferredType === 'timestamp')
  const idColumns = rawColumns.filter((c) => /(_id|_key)$/i.test(c.name))
  const measureColumns = rawColumns.filter(
    (c) =>
      (c.inferredType === 'decimal' || c.inferredType === 'integer') &&
      /amount|price|cost|qty|quantity|revenue|count|total|sales|profit|discount|tax/.test(c.name.toLowerCase()) &&
      !idColumns.includes(c)
  )
  const otherColumns = rawColumns.filter(
    (c) => !dateColumns.includes(c) && !idColumns.includes(c) && !measureColumns.includes(c)
  )

  // ── 1. Build the Fact table ───────────────────────────────────────────────
  const factId = uuid()
  const factPKName = `${toSnake(sourceLabel)}_key`
  const factPK: Column = {
    id: uuid(),
    name: factPKName,
    type: 'integer',
    isPK: true,
    isFK: false,
    reason: explainColumn(factPKName, true, false, sourceLabel),
  }

  const factMeasures: Column[] = measureColumns.map((c) => ({
    id: uuid(),
    name: c.name,
    type: c.inferredType as ColumnType,
    isPK: false,
    isFK: false,
    reason: explainColumn(c.name, false, false, sourceLabel),
  }))

  // Degenerate dimensions stay in fact
  const degenerates: Column[] = otherColumns
    .filter((c) => c.uniqueRatio > 0.8 && c.inferredType === 'varchar')
    .map((c) => ({
      id: uuid(),
      name: c.name,
      type: 'varchar' as ColumnType,
      isPK: false,
      isFK: false,
      reason: explainColumn(c.name, false, false, sourceLabel),
    }))

  // ── 2. Date dimension ────────────────────────────────────────────────────
  // Always create a date dimension if we have date columns or none at all
  const dateDimId = uuid()
  const dateFKCol: Column = {
    id: uuid(),
    name: 'date_key',
    type: 'integer',
    isPK: false,
    isFK: true,
    reason: explainColumn('date_key', false, true, 'dim_date'),
  }

  const dimDate: Table = {
    id: dateDimId,
    name: 'dim_date',
    role: 'dimension',
    position: { x: 600, y: 50 },
    reason: explainTable('dim_date', 'dimension'),
    columns: buildDateDimColumns(),
  }
  tables.push(dimDate)

  // ── 3. Dimension tables from categorical columns ──────────────────────────
  const dimTables: Table[] = []
  const lowCardCols = otherColumns.filter(
    (c) => c.inferredType === 'varchar' && c.uniqueRatio < 0.5 && !degenerates.find((d) => d.name === c.name)
  )

  // Group by prefix to collapse related columns into one dimension
  const dimGroups = groupByPrefix(lowCardCols)

  let dimX = 600
  let dimY = 500
  for (const [groupName, cols] of Object.entries(dimGroups)) {
    const dimId = uuid()
    const dimName = `dim_${toSnake(groupName)}`
    const dimPKName = `${toSnake(groupName)}_key`
    const dimFKCol: Column = {
      id: uuid(),
      name: `${toSnake(groupName)}_key`,
      type: 'integer',
      isPK: false,
      isFK: true,
      reason: explainColumn(`${toSnake(groupName)}_key`, false, true, dimName),
    }

    const dimPK: Column = {
      id: uuid(),
      name: dimPKName,
      type: 'integer',
      isPK: true,
      isFK: false,
      reason: explainColumn(dimPKName, true, false, dimName),
    }

    const dimColumns: Column[] = [
      dimPK,
      ...cols.map((c) => ({
        id: uuid(),
        name: c.name,
        type: c.inferredType as ColumnType,
        isPK: false,
        isFK: false,
        reason: explainColumn(c.name, false, false, dimName),
      })),
    ]

    const dimTable: Table = {
      id: dimId,
      name: dimName,
      role: 'dimension',
      position: { x: dimX, y: dimY },
      reason: explainTable(dimName, 'dimension'),
      columns: dimColumns,
    }
    dimTables.push(dimTable)
    tables.push(dimTable)

    relationships.push({
      id: uuid(),
      sourceTableId: factId,
      sourceColumnId: dimFKCol.id,
      targetTableId: dimId,
      targetColumnId: dimPK.id,
      type: '1:N',
    })

    // Store the FK column to add to fact
    factMeasures.unshift(dimFKCol)

    dimX += 300
    if (dimX > 1200) {
      dimX = 600
      dimY += 250
    }
  }

  // Also handle explicit _id/_key columns as FK references
  const explicitFKs: Column[] = idColumns
    .filter((c) => c.name.toLowerCase() !== factPKName.toLowerCase())
    .map((c) => ({
      id: uuid(),
      name: c.name,
      type: 'integer' as ColumnType,
      isPK: false,
      isFK: true,
      reason: explainColumn(c.name, false, true, sourceLabel),
    }))

  const factColumns: Column[] = [factPK, dateFKCol, ...explicitFKs, ...factMeasures, ...degenerates]

  const factTable: Table = {
    id: factId,
    name: `fact_${toSnake(sourceLabel)}`,
    role: 'fact',
    position: { x: 100, y: 250 },
    reason: explainTable(`fact_${toSnake(sourceLabel)}`, 'fact'),
    columns: factColumns,
  }
  tables.unshift(factTable)

  // Fact → Date relationship
  relationships.push({
    id: uuid(),
    sourceTableId: factId,
    sourceColumnId: dateFKCol.id,
    targetTableId: dateDimId,
    targetColumnId: dimDate.columns[0].id,
    type: '1:N',
  })

  return { tables, relationships }
}

// ─── Natural-language inference ───────────────────────────────────────────────

export function inferFromDescription(description: string): SuggestedSchema {
  // Extract noun-like terms as candidate entity names
  const words = description
    .replace(/[^a-zA-Z0-9\s_]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map((w) => w.toLowerCase())

  // Stopwords to filter
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'have',
    'each', 'per', 'our', 'its', 'into', 'about', 'data', 'table', 'tables',
    'fact', 'dimension', 'model', 'schema',
  ])

  const candidates = [...new Set(words.filter((w) => !stopWords.has(w)))]

  // Heuristically determine which is the main fact entity
  const factKeywords = ['order', 'sale', 'transaction', 'booking', 'purchase', 'shipment', 'event', 'payment', 'claim', 'visit']
  const factCandidate = candidates.find((c) => factKeywords.some((k) => c.includes(k))) ?? candidates[0] ?? 'event'

  const dimCandidates = candidates.filter((c) => c !== factCandidate).slice(0, 4)

  // Build a skeleton schema from the description
  const columns: ColumnDraft[] = [
    { name: `${factCandidate}_amount`, inferredType: 'decimal', sampleValues: [], uniqueRatio: 1, nullRatio: 0 },
    { name: `${factCandidate}_quantity`, inferredType: 'integer', sampleValues: [], uniqueRatio: 0.9, nullRatio: 0 },
    ...dimCandidates.map((d) => ({
      name: `${d}_name`,
      inferredType: 'varchar' as ColumnType,
      sampleValues: [],
      uniqueRatio: 0.1,
      nullRatio: 0,
    })),
  ]

  return inferFromColumns(columns, factCandidate)
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toSnake(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
}

function groupByPrefix(cols: ColumnDraft[]): Record<string, ColumnDraft[]> {
  const groups: Record<string, ColumnDraft[]> = {}
  for (const col of cols) {
    // Use first word as group key (e.g. "customer_name" → "customer")
    const prefix = col.name.split(/[_\s]/)[0]
    if (!groups[prefix]) groups[prefix] = []
    groups[prefix].push(col)
  }
  return groups
}

function buildDateDimColumns(): Column[] {
  const pkId = uuid()
  return [
    { id: pkId, name: 'date_key', type: 'integer', isPK: true, isFK: false, reason: explainColumn('date_key', true, false, 'dim_date') },
    { id: uuid(), name: 'full_date', type: 'date', isPK: false, isFK: false, reason: 'The actual calendar date value.' },
    { id: uuid(), name: 'year', type: 'integer', isPK: false, isFK: false, reason: 'Calendar year. Enables year-over-year comparisons.' },
    { id: uuid(), name: 'quarter', type: 'integer', isPK: false, isFK: false, reason: 'Fiscal quarter (1–4). Common reporting granularity.' },
    { id: uuid(), name: 'month', type: 'integer', isPK: false, isFK: false, reason: 'Calendar month (1–12).' },
    { id: uuid(), name: 'month_name', type: 'varchar', isPK: false, isFK: false, reason: 'Month name ("January") for display in reports.' },
    { id: uuid(), name: 'week_of_year', type: 'integer', isPK: false, isFK: false, reason: 'ISO week number (1–53).' },
    { id: uuid(), name: 'day_of_week', type: 'varchar', isPK: false, isFK: false, reason: 'Day name ("Monday") for weekday analysis.' },
    { id: uuid(), name: 'is_weekend', type: 'boolean', isPK: false, isFK: false, reason: 'Flag for weekend days — useful for traffic/sales patterns.' },
  ]
}
