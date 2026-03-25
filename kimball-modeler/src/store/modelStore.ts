import { create } from 'zustand'
import { v4 as uuid } from 'uuid'
import type { DataModel, Table, Column, Relationship, SavedModelMeta } from '../types/schema'
import { exportJSON, importJSON, listSavedModels, saveModelToStorage, deleteModelFromStorage } from '../utils/fileIO'

interface ModelStore {
  // Active model
  model: DataModel | null
  selectedTableId: string | null

  // Actions: model lifecycle
  newModel: (name: string, description?: string) => void
  loadModel: (model: DataModel) => void
  setModelName: (name: string) => void

  // Actions: tables
  addTable: (table: Table) => void
  updateTable: (id: string, patch: Partial<Table>) => void
  deleteTable: (id: string) => void
  setTablePosition: (id: string, pos: { x: number; y: number }) => void
  selectTable: (id: string | null) => void

  // Actions: columns
  addColumn: (tableId: string, column: Omit<Column, 'id'>) => void
  updateColumn: (tableId: string, columnId: string, patch: Partial<Column>) => void
  deleteColumn: (tableId: string, columnId: string) => void

  // Actions: relationships
  addRelationship: (rel: Omit<Relationship, 'id'>) => void
  updateRelationship: (id: string, patch: Partial<Relationship>) => void
  deleteRelationship: (id: string) => void

  // Actions: persistence
  exportCurrentModel: () => void
  importModelFromFile: (file: File) => Promise<void>
  saveToStorage: () => void
  loadFromStorage: (id: string) => void
  deleteFromStorage: (id: string) => void
  listSaved: () => SavedModelMeta[]

  // Actions: batch load (from inference)
  loadSuggestedSchema: (tables: Table[], relationships: Relationship[], sourceName: string) => void
}

function now() {
  return new Date().toISOString()
}

function touch(model: DataModel): DataModel {
  return { ...model, updatedAt: now() }
}

export const useModelStore = create<ModelStore>((set, get) => ({
  model: null,
  selectedTableId: null,

  newModel: (name, description = '') => {
    set({
      model: {
        id: uuid(),
        name,
        description,
        tables: [],
        relationships: [],
        createdAt: now(),
        updatedAt: now(),
      },
      selectedTableId: null,
    })
  },

  loadModel: (model) => set({ model, selectedTableId: null }),

  setModelName: (name) =>
    set((s) => s.model ? { model: touch({ ...s.model, name }) } : {}),

  addTable: (table) =>
    set((s) =>
      s.model
        ? { model: touch({ ...s.model, tables: [...s.model.tables, table] }) }
        : {}
    ),

  updateTable: (id, patch) =>
    set((s) =>
      s.model
        ? {
            model: touch({
              ...s.model,
              tables: s.model.tables.map((t) => (t.id === id ? { ...t, ...patch } : t)),
            }),
          }
        : {}
    ),

  deleteTable: (id) =>
    set((s) =>
      s.model
        ? {
            model: touch({
              ...s.model,
              tables: s.model.tables.filter((t) => t.id !== id),
              relationships: s.model.relationships.filter(
                (r) => r.sourceTableId !== id && r.targetTableId !== id
              ),
            }),
            selectedTableId: s.selectedTableId === id ? null : s.selectedTableId,
          }
        : {}
    ),

  setTablePosition: (id, pos) =>
    set((s) =>
      s.model
        ? {
            model: {
              ...s.model,
              tables: s.model.tables.map((t) => (t.id === id ? { ...t, position: pos } : t)),
            },
          }
        : {}
    ),

  selectTable: (id) => set({ selectedTableId: id }),

  addColumn: (tableId, column) =>
    set((s) =>
      s.model
        ? {
            model: touch({
              ...s.model,
              tables: s.model.tables.map((t) =>
                t.id === tableId
                  ? { ...t, columns: [...t.columns, { ...column, id: uuid() }] }
                  : t
              ),
            }),
          }
        : {}
    ),

  updateColumn: (tableId, columnId, patch) =>
    set((s) =>
      s.model
        ? {
            model: touch({
              ...s.model,
              tables: s.model.tables.map((t) =>
                t.id === tableId
                  ? {
                      ...t,
                      columns: t.columns.map((c) =>
                        c.id === columnId ? { ...c, ...patch } : c
                      ),
                    }
                  : t
              ),
            }),
          }
        : {}
    ),

  deleteColumn: (tableId, columnId) =>
    set((s) =>
      s.model
        ? {
            model: touch({
              ...s.model,
              tables: s.model.tables.map((t) =>
                t.id === tableId
                  ? { ...t, columns: t.columns.filter((c) => c.id !== columnId) }
                  : t
              ),
            }),
          }
        : {}
    ),

  addRelationship: (rel) =>
    set((s) =>
      s.model
        ? {
            model: touch({
              ...s.model,
              relationships: [...s.model.relationships, { ...rel, id: uuid() }],
            }),
          }
        : {}
    ),

  updateRelationship: (id, patch) =>
    set((s) =>
      s.model
        ? {
            model: touch({
              ...s.model,
              relationships: s.model.relationships.map((r) =>
                r.id === id ? { ...r, ...patch } : r
              ),
            }),
          }
        : {}
    ),

  deleteRelationship: (id) =>
    set((s) =>
      s.model
        ? {
            model: touch({
              ...s.model,
              relationships: s.model.relationships.filter((r) => r.id !== id),
            }),
          }
        : {}
    ),

  exportCurrentModel: () => {
    const { model } = get()
    if (model) exportJSON(model)
  },

  importModelFromFile: async (file) => {
    const model = await importJSON(file)
    if (model) set({ model, selectedTableId: null })
  },

  saveToStorage: () => {
    const { model } = get()
    if (model) saveModelToStorage(model)
  },

  loadFromStorage: (id) => {
    const raw = localStorage.getItem(`kimball_model_${id}`)
    if (raw) {
      try {
        const model = JSON.parse(raw) as DataModel
        set({ model, selectedTableId: null })
      } catch {
        console.error('Failed to parse model from storage')
      }
    }
  },

  deleteFromStorage: (id) => {
    deleteModelFromStorage(id)
  },

  listSaved: () => listSavedModels(),

  loadSuggestedSchema: (tables, relationships, sourceName) => {
    const existing = get().model
    const modelId = existing?.id ?? uuid()
    const t = now()
    set({
      model: {
        id: modelId,
        name: existing?.name ?? sourceName,
        description: existing?.description ?? '',
        tables,
        relationships,
        createdAt: existing?.createdAt ?? t,
        updatedAt: t,
      },
      selectedTableId: null,
    })
  },
}))
