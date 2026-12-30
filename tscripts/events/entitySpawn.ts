import { EntityInitializationCause, system, world } from '@minecraft/server'
import { isThrownEgg, ORE_CHICKENS_BY_ID, playEggThrow } from '../features/chickens'
import { rememberBirth } from '../features/coop'

world.afterEvents.entitySpawn.subscribe(({ entity, cause }) => {
    if (cause === EntityInitializationCause.Loaded || !entity.isValid) return
    if (isThrownEgg(entity)) {
        playEggThrow(entity)
        return
    }
    if (!ORE_CHICKENS_BY_ID.has(entity.typeId)) return
    system.run(() => rememberBirth(entity))
})
