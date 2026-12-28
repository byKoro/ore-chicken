import { world } from '@minecraft/server'
import { discoverFromBasket, reachFromItem, STEP_BY_ITEM } from '../features/journal'

world.afterEvents.playerInventoryItemChange.subscribe(
    (event) => {
        discoverFromBasket(event)
        reachFromItem(event)
    },
    { includeItems: [...STEP_BY_ITEM.keys()] },
)
