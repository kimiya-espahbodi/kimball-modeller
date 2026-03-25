export const KIMBALL_REASONS = {
  factTable: (grain: string) =>
    `This is a **Fact table**. It records measurable business events (grain: ${grain}). Numeric measures like amounts and quantities live here — they can be summed, averaged, or counted across any dimension.`,

  dimensionTable: (context: string) =>
    `This is a **Dimension table**. It provides the "${context}" context for your facts — the WHO, WHAT, WHERE, and WHEN. Dimensions are the axes you filter and group by in reports.`,

  dateRequired: () =>
    `Kimball's first rule: **always have a Date dimension**. Every fact should have a date foreign key. The Date dimension lets you slice metrics by year, quarter, month, week, or day without complex SQL date functions.`,

  surrogateKey: (table: string) =>
    `This is a **surrogate key** for ${table}. Kimball recommends simple integer keys (not natural/business keys) in dimension tables. This isolates your warehouse from source system changes and enables Slowly Changing Dimension (SCD) patterns.`,

  foreignKey: (factTable: string, dimTable: string) =>
    `This **foreign key** links ${factTable} to ${dimTable}. In a star schema, every fact row must resolve to exactly one dimension member — this join path is what makes dimensional queries fast.`,

  measureColumn: (col: string) =>
    `"${col}" is a **fact measure** — a numeric value describing the event. Additive measures (can SUM across all dims) are the most useful. Non-additive measures (ratios, percentages) need care.`,

  degenerateDimension: (col: string) =>
    `"${col}" looks like a **degenerate dimension** — a transaction identifier (order number, invoice ID) that provides context but doesn't warrant its own dimension table. Kimball says keep it in the fact table.`,

  junkDimension: () =>
    `Low-cardinality flags and status codes are good candidates for a **Junk dimension** — a single small dimension table that consolidates miscellaneous booleans/flags, reducing the number of foreign keys in the fact table.`,

  conformedDimension: (dim: string) =>
    `"${dim}" is a **conformed dimension** — it should have the same structure across all fact tables in your data warehouse. This is the Kimball Bus Architecture: shared dimensions enable cross-process drill-across queries.`,

  slowlyChangingDimension: () =>
    `Consider **Slowly Changing Dimensions (SCD)**. Kimball defines: Type 1 (overwrite — no history), Type 2 (add new row with date range — full history), Type 3 (add column — limited history). Type 2 is most common for customer/product changes.`,
} as const

export function explainTable(name: string, role: 'fact' | 'dimension' | 'bridge' | 'unknown'): string {
  const lower = name.toLowerCase()
  if (role === 'fact') return KIMBALL_REASONS.factTable('one row per business event')
  if (role === 'dimension') {
    if (/date|time|calendar/.test(lower)) return KIMBALL_REASONS.dateRequired()
    const context = name.replace(/^dim_?/i, '').replace(/_/g, ' ')
    return KIMBALL_REASONS.dimensionTable(context)
  }
  return `This table's role is "${role}". Assign it as a fact or dimension to get Kimball guidance.`
}

export function explainColumn(colName: string, isPK: boolean, isFK: boolean, tableName: string): string {
  if (isPK) return KIMBALL_REASONS.surrogateKey(tableName)
  if (isFK) return KIMBALL_REASONS.foreignKey(tableName, colName.replace(/_key|_id/gi, '').replace(/_/g, ' '))
  const lower = colName.toLowerCase()
  if (/amount|price|cost|qty|quantity|revenue|count|total|sales|profit/.test(lower)) {
    return KIMBALL_REASONS.measureColumn(colName)
  }
  if (/order_num|invoice|ticket|transaction|receipt/.test(lower)) {
    return KIMBALL_REASONS.degenerateDimension(colName)
  }
  return `"${colName}" is a descriptive attribute providing context for analysis.`
}
