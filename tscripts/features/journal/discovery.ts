import { system, type Entity, type PlayerInventoryItemChangeAfterEvent } from '@minecraft/server'
import { ENTITY_PROPERTY_IDS } from '../../shared/identifiers'
import { CHICKEN_BY_BASKET } from '../basket'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { Journal } from './Journal'

const BIRTH_REACH = 16
const DRAW_SETTLE_TICKS = 5

export const discoverFromBasket = ({ player, itemStack, beforeItemStack }: PlayerInventoryItemChangeAfterEvent): void => {
    for (const item of [itemStack, beforeItemStack]) {
        const chickenId = item && CHICKEN_BY_BASKET.get(item.typeId)
        const chicken = chickenId ? ORE_CHICKENS_BY_ID.get(chickenId) : undefined
        if (chicken) new Journal(player).discover(chicken.kind)
    }
}

const creditBirth = (chick: Entity): void => {
    if (!chick.isValid) return
    const chicken = ORE_CHICKENS_BY_ID.get(chick.typeId)
    if (!chicken || chick.getProperty(ENTITY_PROPERTY_IDS.lineage) !== chicken.lineage) return
    const [player] = chick.dimension.getPlayers({ location: chick.location, maxDistance: BIRTH_REACH, closest: 1 })
    if (player) new Journal(player).discover(chicken.kind)
}

export const discoverBirth = (chick: Entity): void => {
    system.runTimeout(() => creditBirth(chick), DRAW_SETTLE_TICKS)
}
