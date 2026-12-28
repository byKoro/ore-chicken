import { system, type Dimension, type Entity, type Vector3 } from '@minecraft/server'
import { ENTITY_EVENT_IDS, ENTITY_PROPERTY_IDS } from '../../shared/identifiers'
import { STATUE_OXIDATION } from './catalog'
import type { ChickenState } from './types'

const EMERGE_TICKS = 20

const oxidationOf = (entity: Entity): number => {
    const value = entity.getProperty(ENTITY_PROPERTY_IDS.oxidation)
    return typeof value === 'number' ? value : 0
}

export const readChickenState = (entity: Entity): ChickenState => ({
    baby: entity.hasComponent('minecraft:is_baby'),
    nameTag: entity.nameTag,
    oxidation: oxidationOf(entity),
    waxed: entity.getProperty(ENTITY_PROPERTY_IDS.wax) === true,
})

const restoreTraits = (chicken: Entity, { oxidation, waxed }: ChickenState): void => {
    if (!chicken.isValid || (oxidation === 0 && !waxed)) return
    chicken.setProperty(ENTITY_PROPERTY_IDS.oxidation, oxidation)
    chicken.setProperty(ENTITY_PROPERTY_IDS.wax, waxed)
    if (oxidation >= STATUE_OXIDATION) chicken.triggerEvent(ENTITY_EVENT_IDS.becomeStatue)
}

const spawnEventFor = (baby: boolean, emerging: boolean): string => {
    if (emerging) return baby ? ENTITY_EVENT_IDS.emergeChick : ENTITY_EVENT_IDS.emergeAdult
    return baby ? ENTITY_EVENT_IDS.restoreChick : ENTITY_EVENT_IDS.growUp
}

export const revealChicken = (entity: Entity): void => {
    if (entity.isValid && entity.getProperty(ENTITY_PROPERTY_IDS.emerging) === true) entity.setProperty(ENTITY_PROPERTY_IDS.emerging, false)
}

export const spawnOreChicken = (
    id: string,
    dimension: Dimension,
    location: Vector3,
    state: ChickenState,
    emerging = false,
    spawnEvent = spawnEventFor(state.baby, emerging),
): Entity => {
    const chicken = dimension.spawnEntity(id, location, { spawnEvent })
    if (state.nameTag) chicken.nameTag = state.nameTag
    system.runTimeout(() => restoreTraits(chicken, state), 1)
    if (emerging) system.runTimeout(() => revealChicken(chicken), EMERGE_TICKS)
    return chicken
}
