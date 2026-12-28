import { world } from '@minecraft/server'
import { closeCoopHalf } from '../features/coop'
import { machines } from '../features/machines'

world.afterEvents.blockContainerClosed.subscribe(({ block, closeSource }) => {
    closeCoopHalf(block, closeSource.entity)
    machines.closed(block, closeSource.entity)
})
