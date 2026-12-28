import { EntityInitializationCause, system, world } from '@minecraft/server'
import { ORE_CHICKENS_BY_ID } from '../features/chickens'
import { rememberBirth } from '../features/coop'

world.afterEvents.entitySpawn.subscribe(({ entity, cause }) => {
    if (cause === EntityInitializationCause.Loaded || !entity.isValid || !ORE_CHICKENS_BY_ID.has(entity.typeId)) return
    system.run(() => rememberBirth(entity))
})
