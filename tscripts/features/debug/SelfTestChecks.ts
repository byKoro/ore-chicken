import type { Dimension, Entity, Vector3 } from '@minecraft/server'
import { ENTITY_PROPERTY_IDS } from '../../shared/identifiers'
import { ORE_CHICKENS_BY_ID, spawnOreChicken, type ChickenState } from '../chickens'
import type { SelfTestRecorder } from './types'

export type AgeName = 'baby' | 'adult' | 'mixed'

export const isBaby = (chicken: Entity): boolean => chicken.hasComponent('minecraft:is_baby')

export const ageOf = (chicken: Entity): AgeName => {
    const adultGroup = chicken.hasComponent('minecraft:rideable')
    if (isBaby(chicken) === adultGroup) return 'mixed'
    return adultGroup ? 'adult' : 'baby'
}

export const movementOf = (chicken: Entity): number | undefined => chicken.getComponent('minecraft:movement')?.currentValue

export const checkAll = (report: SelfTestRecorder, name: string, total: number, problems: readonly string[]): boolean =>
    report.check(name, problems.length === 0, problems.length === 0 ? `${total} of ${total}` : problems.join('; '))

export const failedNames = (facts: Readonly<Record<string, boolean>>): string[] =>
    Object.entries(facts)
        .filter(([, holds]) => !holds)
        .map(([name]) => `not true: ${name}`)

export const freshState = (traits: Partial<ChickenState> = {}): ChickenState => ({
    baby: false,
    nameTag: '',
    oxidation: 0,
    waxed: false,
    ...traits,
})

export const spawnAdult = (id: string, dimension: Dimension, location: Vector3): Entity =>
    spawnOreChicken(id, dimension, location, freshState())

export const setLineage = (chicken: Entity, lineage: number | undefined): void => {
    if (lineage !== undefined) chicken.setProperty(ENTITY_PROPERTY_IDS.lineage, lineage)
}

export const lineageIn = (chicken: Entity): unknown => chicken.getProperty(ENTITY_PROPERTY_IDS.lineage)

export const lineageOf = (id: string): number | undefined => ORE_CHICKENS_BY_ID.get(id)?.lineage

export const hasFinalKind = (chicken: Entity): boolean => lineageIn(chicken) === lineageOf(chicken.typeId)

export const kindOf = ({ typeId }: Entity): string => ORE_CHICKENS_BY_ID.get(typeId)?.kind ?? typeId

export const tally = (values: readonly string[]): string => {
    const counts = values.reduce((found, value) => found.set(value, (found.get(value) ?? 0) + 1), new Map<string, number>())
    return [...counts].map(([value, count]) => `${value} x${count}`).join(', ') || 'none'
}
