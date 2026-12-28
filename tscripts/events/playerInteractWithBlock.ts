import { world } from '@minecraft/server'
import { placeCoopExpansion, refuseBusyCoop, separateLoneHalf, useBasketOnCoop } from '../features/coop'

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    placeCoopExpansion(event)
    if (!event.cancel) separateLoneHalf(event)
    if (!event.cancel) useBasketOnCoop(event)
    if (!event.cancel) refuseBusyCoop(event)
})
