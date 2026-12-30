import { DimensionTypes, world } from '@minecraft/server'
import { revealChicken } from '../features/chickens'
import { adoptMarker, coops } from '../features/coop'
import { freeSavedChicken } from '../features/copper'
import { learnBlockNumbers } from '../features/journal'
import { machines } from '../features/machines'
import { nests } from '../features/nests'
import { COOP_MARKER_ID } from '../shared/identifiers'

world.afterEvents.worldLoad.subscribe(() => {
    learnBlockNumbers()
    DimensionTypes.getAll()
        .map(({ typeId }) => world.getDimension(typeId))
        .forEach((dimension) => {
            dimension.getEntities({ families: ['chicken'] }).forEach((chicken) => {
                revealChicken(chicken)
                freeSavedChicken(chicken)
                nests.adopt(chicken)
                coops.adopt(chicken)
            })
            dimension.getEntities({ type: COOP_MARKER_ID }).forEach(adoptMarker)
            machines.visualIds.forEach((type) => dimension.getEntities({ type }).forEach((visual) => machines.adoptVisual(visual)))
        })
})
