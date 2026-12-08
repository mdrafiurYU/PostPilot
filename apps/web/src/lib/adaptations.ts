import type { Adaptation, Platform } from '@/types'

/** Group adaptations by platform, preserving any extra fields on each item. */
export function groupByPlatform<T extends Adaptation>(adaptations: T[]): Map<Platform, T[]> {
  const map = new Map<Platform, T[]>()
  for (const adaptation of adaptations) {
    const existing = map.get(adaptation.platform) ?? []
    map.set(adaptation.platform, [...existing, adaptation])
  }
  return map
}
