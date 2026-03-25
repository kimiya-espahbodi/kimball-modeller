import type { DataModel, SavedModelMeta } from '../types/schema'

const STORAGE_INDEX_KEY = 'kimball_model_index'

export function exportJSON(model: DataModel): void {
  const blob = new Blob([JSON.stringify(model, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${model.name.replace(/\s+/g, '_')}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export async function importJSON(file: File): Promise<DataModel | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const model = JSON.parse(e.target?.result as string) as DataModel
        resolve(model)
      } catch {
        alert('Invalid model file.')
        resolve(null)
      }
    }
    reader.readAsText(file)
  })
}

export function saveModelToStorage(model: DataModel): void {
  localStorage.setItem(`kimball_model_${model.id}`, JSON.stringify(model))

  // Update index
  const index = loadIndex()
  const meta: SavedModelMeta = {
    id: model.id,
    name: model.name,
    description: model.description,
    updatedAt: model.updatedAt,
  }
  const existing = index.findIndex((m) => m.id === model.id)
  if (existing >= 0) {
    index[existing] = meta
  } else {
    index.unshift(meta)
  }
  localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(index))
}

export function listSavedModels(): SavedModelMeta[] {
  return loadIndex()
}

export function deleteModelFromStorage(id: string): void {
  localStorage.removeItem(`kimball_model_${id}`)
  const index = loadIndex().filter((m) => m.id !== id)
  localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(index))
}

function loadIndex(): SavedModelMeta[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_INDEX_KEY) ?? '[]')
  } catch {
    return []
  }
}
