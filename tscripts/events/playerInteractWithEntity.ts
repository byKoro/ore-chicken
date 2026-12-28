import { world } from '@minecraft/server'
import { catchChicken } from '../features/basket'
import { convertChicken } from '../features/chickens'
import { nests } from '../features/nests'

world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
    catchChicken(event)
    convertChicken(event)
    nests.wakeByHand(event)
})
