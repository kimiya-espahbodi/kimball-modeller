export type ColumnType = 'integer' | 'decimal' | 'varchar' | 'date' | 'boolean' | 'timestamp'
export type TableRole = 'fact' | 'dimension' | 'bridge' | 'unknown'
export type RelationshipType = '1:N' | 'N:M' | 'degenerate'

export interface Column {
  id: string
  name: string
  type: ColumnType
  isPK: boolean
  isFK: boolean
  reason?: string
}

export interface Table {
  id: string
  name: string
  role: TableRole
  columns: Column[]
  position: { x: number; y: number }
  reason?: string
}

export interface Relationship {
  id: string
  sourceTableId: string
  sourceColumnId: string
  targetTableId: string
  targetColumnId: string
  type: RelationshipType
}

export interface DataModel {
  id: string
  name: string
  description: string
  tables: Table[]
  relationships: Relationship[]
  createdAt: string
  updatedAt: string
}

export interface SavedModelMeta {
  id: string
  name: string
  description: string
  updatedAt: string
}
