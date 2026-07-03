import { existsSync, readFileSync } from 'fs'
import path from 'path'
import type { BuildingFootprint } from '../src/lib/shadow-engine'

export interface CanopyFile {
  generated_at: string
  source: string
  count: number
  buildings: BuildingFootprint[]
}

export const CANOPY_PATH = path.join(__dirname, '..', 'data', 'canopy.json')

export function loadCanopyFootprints(filePath: string = CANOPY_PATH): BuildingFootprint[] {
  if (!existsSync(filePath)) return []

  try {
    const json = JSON.parse(readFileSync(filePath, 'utf-8')) as Partial<CanopyFile>
    if (!Array.isArray(json.buildings)) return []

    return json.buildings
      .filter((row): row is BuildingFootprint => {
        return (
          typeof row?.id === 'string' &&
          row.height_m != null &&
          Number.isFinite(row.height_m) &&
          Array.isArray(row.footprint) &&
          row.footprint.length >= 4
        )
      })
      .map((row) => ({ ...row, kind: 'tree' }))
  } catch (err) {
    console.warn(
      `Could not load canopy data from ${filePath}; continuing with building-only forecasts. ` +
        `${err instanceof Error ? err.message : String(err)}`
    )
    return []
  }
}
