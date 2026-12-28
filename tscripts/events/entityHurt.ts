import { world } from '@minecraft/server'
import { nests } from '../features/nests'

world.afterEvents.entityHurt.subscribe((event) => nests.wakeByHit(event), { entityFilter: { families: ['chicken'] } })
