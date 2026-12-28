import type { DataDrivenEntityTriggerAfterEvent, Entity } from '@minecraft/server'
import { blockAt } from '../../shared/blocks'
import { isAlive } from '../../shared/entity'
import { COPPER_CHICKEN_ID, ENTITY_EVENT_IDS, ENTITY_PROPERTY_IDS } from '../../shared/identifiers'
import { MAX_OXIDATION, readChickenState, STATUE_OXIDATION } from '../chickens'
import { oxidizedStatueFacing } from './StatuePermutation'

const ADVANCE_CHANCE = 0.2

const turnIntoStatue = (chicken: Entity): void => {
    const cell = blockAt(chicken.dimension, chicken.location)
    if (!cell?.isAir) return
    cell.setPermutation(oxidizedStatueFacing(chicken.getRotation().y))
    chicken.remove()
}

export const oxidizeChicken = ({ entity }: DataDrivenEntityTriggerAfterEvent): void => {
    if (!isAlive(entity) || entity.getProperty(ENTITY_PROPERTY_IDS.housed) === 'out') return
    const { oxidation, waxed } = readChickenState(entity)
    if (waxed) return
    if (oxidation === MAX_OXIDATION) {
        turnIntoStatue(entity)
        return
    }
    if (Math.random() >= ADVANCE_CHANCE) return
    const next = oxidation + 1
    entity.setProperty(ENTITY_PROPERTY_IDS.oxidation, next)
    if (next === STATUE_OXIDATION) entity.triggerEvent(ENTITY_EVENT_IDS.becomeStatue)
    if (next === MAX_OXIDATION) turnIntoStatue(entity)
}

export const freeSavedChicken = (entity: Entity): void => {
    if (entity.typeId !== COPPER_CHICKEN_ID || readChickenState(entity).oxidation >= STATUE_OXIDATION) return
    if (entity.getComponent('minecraft:movement')?.currentValue === 0) entity.triggerEvent(ENTITY_EVENT_IDS.leaveStatue)
}
