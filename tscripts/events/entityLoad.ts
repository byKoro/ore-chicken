import { world } from '@minecraft/server'
import { revealChicken } from '../features/chickens'
import { adoptMarker, coops } from '../features/coop'
import { freeSavedChicken } from '../features/copper'
import { machines } from '../features/machines'
import { nests } from '../features/nests'

world.afterEvents.entityLoad.subscribe(({ entity }) => {
    adoptMarker(entity)
    if (!entity.isValid) return
    if (machines.isVisual(entity.typeId)) machines.adoptVisual(entity)
    else {
        revealChicken(entity)
        freeSavedChicken(entity)
        nests.adopt(entity)
        coops.adopt(entity)
    }
})
