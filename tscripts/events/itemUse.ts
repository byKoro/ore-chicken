import { world } from '@minecraft/server'
import { guideBook } from '../features/journal'

world.afterEvents.itemUse.subscribe((event) => guideBook.use(event))
