import { world } from '@minecraft/server'
import { openCoopHalf } from '../features/coop'
import { machines } from '../features/machines'

world.afterEvents.blockContainerOpened.subscribe(({ block, openSource }) => {
    openCoopHalf(block, openSource.entity)
    machines.opened(block, openSource.entity)
})
